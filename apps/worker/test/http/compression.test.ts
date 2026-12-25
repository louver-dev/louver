import { assert, describe, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as HttpRouter from "effect/http/HttpRouter";
import * as HttpServerResponse from "effect/http/HttpServerResponse";
import * as Layer from "effect/Layer";

import { Compression } from "../../src/http/compression.ts";

const script = HttpServerResponse.text("start()", {
  contentType: "text/javascript",
  headers: { vary: "origin" },
});

const app = Layer.merge(Compression, HttpRouter.add("GET", "/app.js", script));

const headersFor = Effect.fnUntraced(function* (accepted: string) {
  const { handler } = yield* Effect.acquireRelease(
    Effect.sync(() => HttpRouter.toWebHandler(app, { disableLogger: true })),
    ({ dispose }) => Effect.promise(dispose)
  );

  const { headers } = yield* Effect.promise(() =>
    handler(
      new Request("http://localhost/app.js", {
        headers: { "accept-encoding": accepted },
      })
    )
  );

  return headers;
});

describe("compression", () => {
  it.effect.each([
    { accepted: "gzip, deflate, br;q=0.5", encoding: "br" },
    { accepted: "br;q=0, GZIP", encoding: "gzip" },
    { accepted: "br; q=0.0, gzip;q=0", encoding: null },
    { accepted: "identity", encoding: null },
  ])("answers $accepted with $encoding", ({ accepted, encoding }) =>
    Effect.gen(function* () {
      const headers = yield* headersFor(accepted);

      assert.strictEqual(headers.get("content-encoding"), encoding);
    })
  );

  it.effect("keeps what else the response depends on", () =>
    Effect.gen(function* () {
      const headers = yield* headersFor("br");

      assert.strictEqual(headers.get("vary"), "origin, accept-encoding");
    })
  );
});
