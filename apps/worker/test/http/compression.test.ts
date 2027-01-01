import { promisify } from "node:util";
import { gunzip } from "node:zlib";

import { assert, describe, it } from "@effect/vitest";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as HttpRouter from "effect/http/HttpRouter";
import * as HttpServer from "effect/http/HttpServer";
import * as HttpServerResponse from "effect/http/HttpServerResponse";
import * as Layer from "effect/Layer";
import * as Stream from "effect/Stream";
import * as Str from "effect/String";

import { Compression } from "#worker/http/compression.ts";

const flags = Str.repeat("a flag of the shop, ", 100);
const calls = "application/x-ndjson";

const app = Layer.mergeAll(
  Compression,
  HttpRouter.add(
    "GET",
    "/page",
    HttpServerResponse.text(flags, {
      contentType: "text/html; charset=utf-8",
      headers: { "cache-control": "private, no-store", vary: "cookie" },
    })
  ),
  HttpRouter.add(
    "GET",
    "/calls",
    HttpServerResponse.text(flags, { contentType: calls })
  ),
  HttpRouter.add(
    "GET",
    "/live",
    HttpServerResponse.stream(Stream.encodeText(Stream.make(flags)), {
      contentType: calls,
    })
  ),
  HttpRouter.add(
    "GET",
    "/louver/sdk/v1/rulesets",
    HttpServerResponse.stream(Stream.encodeText(Stream.make(flags)), {
      contentType: "text/event-stream",
    })
  ),
  HttpRouter.add(
    "GET",
    "/louver/sdk/v1/flags",
    HttpServerResponse.stream(Stream.empty, {
      contentType: "text/event-stream",
    })
  ),
  HttpRouter.add(
    "GET",
    "/font",
    HttpServerResponse.text(flags, { contentType: "font/woff2" })
  )
).pipe(Layer.provide(HttpServer.layerServices));

const get = Effect.fnUntraced(function* (
  path: string,
  headers: Readonly<Record<string, string>>
) {
  const { handler } = yield* Effect.acquireRelease(
    Effect.sync(() => HttpRouter.toWebHandler(app, { disableLogger: true })),
    ({ dispose }) => Effect.promise(dispose)
  );

  const response = yield* Effect.promise(() =>
    handler(new Request(`http://localhost${path}`, { headers }))
  );

  const bytes = yield* Effect.promise(() => response.bytes());

  return {
    bytes,
    body: new TextDecoder().decode(bytes),
    headers: response.headers,
  };
});

const everything = { "accept-encoding": "gzip, br" };
const ownPage = { ...everything, "sec-fetch-site": "same-origin" };

describe("compression", () => {
  it.effect.each([
    { encoding: "br", path: "/page", site: "none" },
    { encoding: "br", path: "/page", site: "same-origin" },
    { encoding: "br", path: "/calls", site: "same-origin" },
    { encoding: null, path: "/page", site: "same-site" },
    { encoding: null, path: "/page", site: "cross-site" },
    { encoding: null, path: "/calls", site: "cross-site" },
  ])("answers $path with $encoding when $site asks", (example) =>
    Effect.gen(function* () {
      const { headers } = yield* get(example.path, {
        ...everything,
        "sec-fetch-site": example.site,
      });

      assert.strictEqual(headers.get("content-encoding"), example.encoding);
    })
  );

  it.effect.each([
    { control: "private, no-store, no-transform", path: "/page" },
    { control: "no-transform", path: "/calls" },
  ])("forbids a proxy to compress $path for another website", (example) =>
    Effect.gen(function* () {
      const { headers } = yield* get(example.path, {
        ...everything,
        "sec-fetch-site": "cross-site",
      });

      assert.strictEqual(headers.get("cache-control"), example.control);
    })
  );

  it.effect("compresses nothing when nobody says who asks", () =>
    Effect.gen(function* () {
      const { body, headers } = yield* get("/page", everything);

      assert.isNull(headers.get("content-encoding"));

      assert.strictEqual(body, flags);
    })
  );

  it.effect("sends each change of a stream at once", () =>
    Effect.gen(function* () {
      const { headers } = yield* get("/live", ownPage);

      assert.isNull(headers.get("content-encoding"));
    })
  );

  it.effect.each([
    { accepted: "br, gzip", encoding: "gzip", path: "/louver/sdk/v1/rulesets" },
    { accepted: "br", encoding: null, path: "/louver/sdk/v1/rulesets" },
    { accepted: "br, gzip", encoding: null, path: "/louver/sdk/v1/flags" },
  ])("answers $accepted for $path with $encoding", (example) =>
    Effect.gen(function* () {
      const { headers } = yield* get(example.path, {
        "accept-encoding": example.accepted,
      });

      assert.strictEqual(headers.get("content-encoding"), example.encoding);
    })
  );

  it.effect("sends the rules for servers as a complete gzip file", () =>
    Effect.gen(function* () {
      const { bytes } = yield* get("/louver/sdk/v1/rulesets", everything);

      const rules = yield* Effect.promise(() => promisify(gunzip)(bytes));

      assert.strictEqual(new TextDecoder().decode(rules), flags);
    })
  );

  it.effect("leaves a font as it is", () =>
    Effect.gen(function* () {
      const { headers } = yield* get("/font", ownPage);

      assert.isNull(headers.get("content-encoding"));
    })
  );

  it.effect("hides the length of the content behind white space", () =>
    Effect.gen(function* () {
      const pages = yield* Effect.replicateEffect(get("/page", ownPage), 8);

      assert.isTrue(
        Arr.every(pages, ({ body }) => Str.trimEnd(body) === Str.trimEnd(flags))
      );

      assert.isAbove(
        Arr.dedupe(Arr.map(pages, ({ body }) => body.length)).length,
        1
      );
    })
  );

  it.effect("says what the answer depends on", () =>
    Effect.gen(function* () {
      const { headers } = yield* get("/page", ownPage);

      assert.strictEqual(
        headers.get("vary"),
        "cookie, accept-encoding, sec-fetch-site"
      );
    })
  );
});
