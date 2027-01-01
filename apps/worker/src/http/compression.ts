import { pathOfRulesets } from "@louver/api/sdk";
import * as Arr from "effect/Array";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as Effect from "effect/Effect";
import * as Headers from "effect/http/Headers";
import * as HttpBody from "effect/http/HttpBody";
import * as HttpEffect from "effect/http/HttpEffect";
import * as HttpMiddleware from "effect/http/HttpMiddleware";
import * as HttpPlatform from "effect/http/HttpPlatform";
import * as HttpRouter from "effect/http/HttpRouter";
import * as HttpServerRequest from "effect/http/HttpServerRequest";
import * as HttpServerResponse from "effect/http/HttpServerResponse";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Predicate from "effect/Predicate";
import * as Stream from "effect/Stream";

import { sharedGzip } from "./shared-gzip.ts";

const personal = /^(?:application\/(?:json|x-ndjson)|text\/html)\b/u;
const ownSite = /^(?:none|same-origin)$/u;
const longestPadding = 800;
const blanks = new TextEncoder().encode(" \t");

const isWhole = Predicate.isTagged("Uint8Array");
const isStream = Predicate.isTagged("Stream");

const isPersonal = ({ body, headers }: HttpServerResponse.HttpServerResponse) =>
  isWhole(body) &&
  Option.exists(Headers.get(headers, "content-type"), (type) =>
    personal.test(type)
  );

const isEventStream = ({ headers }: HttpServerResponse.HttpServerResponse) =>
  Option.contains(Headers.get(headers, "content-type"), "text/event-stream");

const comesFromOwnSite = ({ headers }: HttpServerRequest.HttpServerRequest) =>
  Option.exists(Headers.get(headers, "sec-fetch-site"), (site) =>
    ownSite.test(site)
  );

const withEncoded = (
  response: HttpServerResponse.HttpServerResponse,
  content: BodyInit
) => {
  const { headers, status } = response;

  return HttpServerResponse.setBody(
    response,
    HttpBody.raw(
      new Response(content, { encodeBody: "manual", headers, status })
    )
  );
};

const keepEncoding = (response: HttpServerResponse.HttpServerResponse) => {
  const { body, headers } = response;

  return isWhole(body) && Headers.has(headers, "content-encoding")
    ? withEncoded(response, body.body)
    : response;
};

const whiteSpace = Effect.gen(function* () {
  const { intBetween, randomBytes } = yield* SecureRandom.SecureRandom;
  const length = yield* intBetween(0, longestPadding);
  const bytes = yield* randomBytes(length);

  return bytes.map((byte) => blanks[byte % blanks.length] ?? 0);
});

const addTo = (
  response: HttpServerResponse.HttpServerResponse,
  name: "cache-control" | "vary",
  ...values: readonly string[]
) =>
  HttpServerResponse.setHeader(
    response,
    name,
    Arr.join(
      [...Option.toArray(Headers.get(response.headers, name)), ...values],
      ", "
    )
  );

const compress = Effect.gen(function* () {
  const platform = yield* HttpPlatform.HttpPlatform;
  const random = yield* SecureRandom.SecureRandom;

  const compression = {
    algorithms: new Set(["br", "gzip"] as const),
    compressResponse: Effect.fnUntraced(
      function* (
        response: HttpServerResponse.HttpServerResponse,
        encoding: string
      ) {
        const { body } = response;

        const named = HttpServerResponse.setHeader(
          response,
          "content-encoding",
          encoding
        );

        if (isStream(body)) {
          const content = yield* body.stream.pipe(
            sharedGzip,
            Stream.toReadableStreamEffect()
          );

          return withEncoded(named, content);
        }

        if (!isWhole(body)) {
          return named;
        }

        const padding = yield* whiteSpace;
        const padded = new Uint8Array(body.contentLength + padding.length);

        padded.set(body.body);

        padded.set(padding, body.contentLength);

        return HttpServerResponse.setBody(
          named,
          HttpBody.uint8Array(padded, body.contentType)
        );
      },
      Effect.provideService(SecureRandom.SecureRandom, random)
    ),
  } satisfies HttpPlatform.Compression;

  return (
    response: HttpServerResponse.HttpServerResponse,
    algorithms: readonly ("br" | "gzip")[]
  ) =>
    Effect.succeed(response).pipe(
      HttpMiddleware.compression({ algorithms, compressible: () => true }),
      Effect.provideService(HttpPlatform.HttpPlatform, {
        ...platform,
        compression,
      })
    );
});

/**
 * Compresses pages and answers with Brotli or gzip, and lets files pass that are already compressed.
 *
 * The length of a compressed answer can tell another website what is in it (BREACH), if that website
 * can make the browser ask again and again. So only a request that the browser itself or a page of
 * Louver sends gets a compressed answer, and a random amount of white space at its end blurs the
 * length. For everybody else `no-transform` keeps proxies from compressing the answer, because
 * Cloudflare does that with pages and JSON. A stream of the dashboard is never compressed, because
 * a change would wait for the next one.
 *
 * The rules for servers are a stream that gets gzip. No other website can ask for them, because the
 * request needs the secret SDK key in a header. Servers that get the same event share its compressed
 * bytes, because many of them connect at the same time after a restart.
 */
export const Compression = HttpRouter.middleware(
  Effect.map(
    compress,
    (compressed) => (app) =>
      Effect.gen(function* () {
        const request = yield* HttpServerRequest.HttpServerRequest;
        const response = yield* app;

        yield* HttpEffect.appendPreResponseHandler((_request, sent) =>
          sent.pipe(keepEncoding, Effect.succeed)
        );

        if (request.url === pathOfRulesets && isEventStream(response)) {
          return yield* compressed(response, ["gzip"]);
        }

        if (!isPersonal(response)) {
          return response;
        }

        const varied = addTo(
          response,
          "vary",
          "accept-encoding",
          "sec-fetch-site"
        );

        return comesFromOwnSite(request)
          ? yield* compressed(varied, ["br", "gzip"])
          : addTo(varied, "cache-control", "no-transform");
      })
  ),
  { global: true }
).pipe(Layer.provide(SecureRandom.layerWebCrypto));
