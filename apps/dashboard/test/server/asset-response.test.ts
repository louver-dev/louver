import { assert, describe, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Base64 from "effect/encoding/Base64";
import * as HttpRouter from "effect/http/HttpRouter";
import * as HttpServer from "effect/http/HttpServer";
import * as HttpStatus from "effect/http/HttpStatus";

import { assetResponse } from "../../src/server/asset-response.ts";

const code = "start()";
const withBrotli = "the same with Brotli";
const withGzip = "H4sIAAAAAAAAEysuSSwq0dAEAL+aLPkHAAAA";

const assets = {
  "app.js": { br: Base64.encode(withBrotli), gzip: withGzip },
  "text.woff2": { font: Base64.encode("letters") },
};

const load = Effect.fnUntraced(function* (name: string, accepted: string) {
  const app = HttpRouter.add(
    "GET",
    "/",
    assetResponse(assets, name).pipe(Effect.provide(HttpServer.layerServices))
  );

  const { handler } = yield* Effect.acquireRelease(
    Effect.sync(() => HttpRouter.toWebHandler(app, { disableLogger: true })),
    ({ dispose }) => Effect.promise(dispose)
  );

  const response = yield* Effect.promise(() =>
    handler(
      new Request("http://localhost/", {
        headers: { "accept-encoding": accepted },
      })
    )
  );

  const body = yield* Effect.promise(() => response.arrayBuffer());

  return {
    body: Base64.encode(new Uint8Array(body)),
    encoding: response.headers.get("content-encoding"),
    status: response.status,
    type: response.headers.get("content-type"),
  };
});

const found = {
  status: HttpStatus.fromLiteral("Ok"),
  type: "text/javascript; charset=utf-8",
};

describe("a file of the browser app", () => {
  it.effect.each([
    {
      accepted: "gzip, deflate, br;q=0.5",
      body: Base64.encode(withBrotli),
      encoding: "br",
    },
    { accepted: "gzip, br;q=0", body: withGzip, encoding: "gzip" },
    { accepted: "identity", body: Base64.encode(code), encoding: null },
  ])("goes to a browser that accepts $accepted", (example) =>
    Effect.gen(function* () {
      const { accepted, body, encoding } = example;

      const app = yield* load("app.js", accepted);

      assert.deepStrictEqual(app, {
        ...found,
        body,
        encoding,
      });
    })
  );

  it.effect.each(["missing.js", "constructor", "toString", "__proto__"])(
    "is not there with the name %s",
    (name) =>
      Effect.gen(function* () {
        const { status } = yield* load(name, "gzip, br");

        assert.strictEqual(status, HttpStatus.fromLiteral("NotFound"));
      })
  );

  it.effect("stays as it is when it is a font", () =>
    Effect.gen(function* () {
      const font = yield* load("text.woff2", "gzip, br");

      assert.deepStrictEqual(font, {
        ...found,
        body: Base64.encode("letters"),
        encoding: null,
        type: "font/woff2",
      });
    })
  );
});
