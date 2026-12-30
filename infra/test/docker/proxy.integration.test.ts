import { promisify } from "node:util";
import { brotliDecompress } from "node:zlib";

import type { Vitest } from "@effect/vitest";
import { assert, layer as withLayer } from "@effect/vitest";
import { noLimits } from "@louver/contracts/user/access-limits";
import { openBrowser, signIn } from "@louver/worker/test-app";
import { openAssistant } from "@louver/worker/test-assistant";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientResponse from "effect/http/HttpClientResponse";
import * as HttpStatus from "effect/http/HttpStatus";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";

import {
  PublicServer,
  address,
  compose,
  longestSilence,
  nginx,
  nginxOfGuides,
} from "#test/setup/public-server.ts";
import { addFlag, flagName, watchFlag } from "#test/setup/watched-flag.ts";

const ok = HttpStatus.fromLiteral("Ok");
const unauthorized = HttpStatus.fromLiteral("Unauthorized");
const tooManyRequests = HttpStatus.fromLiteral("TooManyRequests");

const Sessions = Schema.Array(Schema.Struct({ ipAddress: Schema.String }));
const Redirect = Schema.Struct({ url: Schema.String });

const decompress = (content: ArrayBuffer) =>
  Effect.promise(() => promisify(brotliDecompress)(content));

const readPage = Effect.fnUntraced(function* (
  { client }: Pick<PublicServer["Service"]["owner"], "client">,
  path: string
) {
  const { headers, text } = yield* client.get(path, { accept: "text/html" });

  return { html: yield* text, location: headers["location"] ?? "" };
});

const readDocument = (path: string) =>
  HttpClient.get(`${address}${path}`).pipe(Effect.flatMap(({ text }) => text));

const originsIn = (text: string) =>
  Arr.dedupe(
    Arr.map(
      [...Str.matchAll(/https?:\/\/[^\s"'<>\\&/]+/gu)(text)],
      ([origin]) => origin
    )
  );

const behindProxy = (
  it: Vitest.MethodsNonLive<HttpClient.HttpClient | PublicServer>
) => {
  it.effect("a person signs in, sees the flags, and signs out", () =>
    Effect.gen(function* () {
      const page = "/projects/kiosk/flags";
      const browser = yield* openBrowser(`${address}/`, address);

      yield* addFlag("kiosk");

      const before = yield* readPage(browser, page);
      const { cookies } = yield* signIn(browser);

      const { html } = yield* readPage(browser, page).pipe(
        Effect.repeat({
          times: 5,
          until: (shown) => Str.includes(flagName)(shown.html),
        })
      );

      yield* browser.post("/louver/auth/sign-out", {});

      const after = yield* readPage(browser, page);

      assert.containSubset(cookies.cookies, [
        {
          name: "__Secure-louver.session_token",
          options: { httpOnly: true, path: "/", secure: true },
        },
      ]);

      assert.include(html, flagName);

      assert.match(before.location, /^\/sign-in\?/u);

      assert.strictEqual(after.location, before.location);
    })
  );

  it.effect("no page and no redirect leads to another address", () =>
    Effect.gen(function* () {
      const { owner } = yield* PublicServer;
      const visitor = yield* openBrowser(`${address}/`, address);

      yield* addFlag("links");

      const [start, moved, ...pages] = yield* Effect.all(
        [
          readPage(visitor, "/"),
          readPage(owner, "/projects//flags"),
          readPage(visitor, "/sign-in"),
          readPage(owner, "/assistants"),
          readPage(owner, "/projects/links/flags"),
        ],
        { concurrency: "unbounded" }
      );

      assert.strictEqual(start.location, "/sign-in");

      assert.strictEqual(moved.location, "/projects/flags");

      assert.deepStrictEqual(
        Arr.map(pages, ({ html }) => originsIn(html)),
        [[address], [address], [address]]
      );
    })
  );

  it.effect("a browser gets scripts once compressed, and keeps them", () =>
    Effect.gen(function* () {
      const { owner } = yield* PublicServer;
      const { html } = yield* readPage(owner, "/assistants");
      const [script = ""] = /(?<=src=")[^"]+\.js/u.exec(html) ?? [];

      const { arrayBuffer, headers } = yield* owner.client.get(script, {
        headers: { "accept-encoding": "gzip, br" },
      });

      const compressed = yield* arrayBuffer;
      const code = yield* decompress(compressed);

      assert.strictEqual(headers["content-encoding"], "br");

      assert.include(headers["cache-control"], "immutable");

      assert.include(code.toString(), "import");
    })
  );

  it.effect(
    "a change arrives at once, also after a long silence",
    () =>
      Effect.gen(function* () {
        const { next, turn } = yield* watchFlag("live");
        const atOnce = next.pipe(Effect.timeout("5 seconds"));

        const first = yield* atOnce;

        yield* turn(true, 0);

        const second = yield* atOnce;

        yield* Effect.sleep(`${longestSilence + 2} seconds`);

        yield* turn(false, 1);

        assert.deepStrictEqual(
          [first, second, yield* atOnce],
          [
            [false, false],
            [true, true],
            [false, false],
          ]
        );
      }),
    60_000
  );

  it.effect("an assistant connects and sees only this address", () =>
    Effect.gen(function* () {
      const { owner } = yield* PublicServer;
      const assistant = yield* openAssistant(address);

      const documents = yield* Effect.forEach(
        [
          "/.well-known/oauth-protected-resource/louver/mcp",
          "/.well-known/oauth-authorization-server/louver/auth",
        ],
        readDocument,
        { concurrency: "unbounded" }
      );

      const { headers } = yield* HttpClient.post(`${address}/louver/mcp`);

      const { location } = yield* readPage(
        owner,
        Str.slice(address.length)(assistant.signIn)
      );

      const [page, query] = Str.split(location, "?");

      const { url } = yield* owner
        .post("/louver/auth/oauth2/consent", {
          accept: true,
          limits: noLimits,
          oauth_query: query ?? "",
        })
        .pipe(Effect.flatMap(HttpClientResponse.schemaBodyJson(Redirect)));

      const token = yield* assistant.receiveToken(url);
      const callStatus = yield* assistant.call(token);

      assert.deepStrictEqual(
        Arr.map([...documents, headers["www-authenticate"] ?? ""], (text) =>
          originsIn(text)
        ),
        [[address], [address], [address]]
      );

      assert.strictEqual(page, "/consent");

      assert.strictEqual(
        new URL(url).searchParams.get("iss"),
        `${address}/louver/auth`
      );

      assert.strictEqual(callStatus, ok);
    })
  );

  it.effect("each visitor has a limit, and nobody chooses it", () =>
    Effect.gen(function* () {
      const { owner, signInAt } = yield* PublicServer;
      const guess = signInAt("127.0.0.2", "wrong password");

      const guesses = yield* Effect.replicateEffect(guess, 4);
      const other = yield* signInAt("127.0.0.3");

      const sessions = yield* owner.client
        .get("/louver/auth/list-sessions")
        .pipe(Effect.flatMap(HttpClientResponse.schemaBodyJson(Sessions)));

      assert.deepStrictEqual(
        [...guesses, other],
        [unauthorized, unauthorized, unauthorized, tooManyRequests, ok]
      );

      assert.include(
        Arr.map(sessions, ({ ipAddress }) => ipAddress),
        "127.0.0.3"
      );
    })
  );
};

const options = {
  concurrent: true,
  excludeTestServices: true,
  timeout: "10 minutes",
} as const;

withLayer(PublicServer.layer(nginx), options)("nginx", behindProxy);

withLayer(PublicServer.layer(nginxOfGuides), options)(
  "nginx with the lines of most guides",
  behindProxy
);

withLayer(PublicServer.layer(compose), options)(
  "the compose file",
  behindProxy
);
