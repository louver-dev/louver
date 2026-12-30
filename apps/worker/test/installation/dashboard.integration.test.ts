import { promisify } from "node:util";
import { brotliDecompress } from "node:zlib";

import * as NodeHttpClient from "@effect/platform-node/NodeHttpClient";
import { assert, it } from "@effect/vitest";
import { EntityKeySchema } from "@louver/contracts/key";
import { NameSchema } from "@louver/contracts/text";
import * as Arr from "effect/Array";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as HttpStatus from "effect/http/HttpStatus";
import * as Layer from "effect/Layer";
import * as Num from "effect/Number";
import * as Str from "effect/String";

import { openBrowser, setUpOwner, startApp } from "#test/setup/app.ts";

const decompress = promisify(brotliDecompress);

type Browser = Effect.Success<ReturnType<typeof openBrowser>>;

const kilobytesOfCode = Effect.fnUntraced(function* (
  { client }: Browser,
  address: string
) {
  const response = yield* client.get(address);
  const page = yield* response.text;
  const links = Str.matchAll(/(?<=(?:href|src)=")[^"]+\.js/gu)(page);
  const files = Arr.dedupe(Arr.map([...links], ([file]) => file));

  const sizes = yield* Effect.forEach(
    files,
    (file) =>
      client.get(file, { headers: { "accept-encoding": "br" } }).pipe(
        Effect.flatMap(({ arrayBuffer }) => arrayBuffer),
        Effect.map(({ byteLength }) => byteLength)
      ),
    { concurrency: "unbounded" }
  );

  return Num.sumAll(sizes) / 1000;
});

class NewApp extends Context.Service<
  NewApp,
  Effect.Success<ReturnType<typeof startApp>>
>()("@louver/worker/test/installation/dashboard.integration.test/NewApp") {
  static readonly layer = Layer.effect(this, startApp()).pipe(
    Layer.provideMerge(NodeHttpClient.layerUndici)
  );
}

it.layer(NewApp.layer)((test) => {
  test.effect("serves the dashboard with its scripts and styles", () =>
    Effect.gen(function* () {
      const { href } = yield* NewApp;
      const { client } = yield* openBrowser(href);
      const response = yield* client.get("/sign-in");
      const page = yield* response.text;

      const [script = ""] = /(?<=src=")[^"]+\.js/u.exec(page) ?? [];
      const [styles = ""] = /(?<=href=")[^"]+\.css/u.exec(page) ?? [];

      assert.include(page, "Set up Louver");

      for (const [path, type, part] of [
        [script, "text/javascript", "import"],
        [styles, "text/css", "@layer"],
      ] as const) {
        const { arrayBuffer, headers, status } = yield* client.get(path, {
          headers: { "accept-encoding": "br" },
        });

        const body = yield* arrayBuffer;
        const content = yield* Effect.promise(() => decompress(body));

        assert.strictEqual(status, HttpStatus.fromLiteral("Ok"));

        assert.include(headers["content-type"], type);

        assert.include(headers["cache-control"], "immutable");

        assert.strictEqual(headers["content-encoding"], "br");

        assert.include(content.toString(), part);
      }

      const { status } = yield* client.head(script);

      assert.strictEqual(status, HttpStatus.fromLiteral("Ok"));
    })
  );

  test.effect("saves a choice only for a page of its own origin", () =>
    Effect.gen(function* () {
      const { href, origin } = yield* NewApp;
      const german = { name: "language", value: "de" };

      const choose = Effect.fnUntraced(function* (sender: string) {
        const { post } = yield* openBrowser(href, sender);
        const { headers, status } = yield* post("/louver/preferences", german);

        return { isSaved: "set-cookie" in headers, status };
      });

      const fromOwnPage = yield* choose(origin);
      const fromAttacker = yield* choose("https://attacker.example");

      assert.deepStrictEqual(fromOwnPage, {
        isSaved: true,
        status: HttpStatus.fromLiteral("NoContent"),
      });

      assert.deepStrictEqual(fromAttacker, {
        isSaved: false,
        status: HttpStatus.fromLiteral("Forbidden"),
      });
    })
  );

  test.effect("loads little code for the sign-in", () =>
    Effect.gen(function* () {
      const { href } = yield* NewApp;
      const visitor = yield* openBrowser(href);
      const kilobytes = yield* kilobytesOfCode(visitor, "/sign-in");

      assert.isBelow(kilobytes, 250);
    })
  );

  test.effect("loads little code for the flag list", () =>
    Effect.gen(function* () {
      const installation = yield* startApp();
      const owner = yield* setUpOwner(installation);

      yield* owner.rpc("projects.create", {
        key: EntityKeySchema.make("kiosk"),
        name: NameSchema.make("Kiosk"),
      });

      const kilobytes = yield* kilobytesOfCode(owner, "/projects/kiosk/flags");

      assert.isBelow(kilobytes, 350);
    })
  );
});
