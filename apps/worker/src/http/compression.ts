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

const personal = /^(?:application\/(?:json|x-ndjson)|text\/html)\b/u;
const ownSite = /^(?:none|same-origin)$/u;
const longestPadding = 800;
const blanks = new TextEncoder().encode(" \t");

const isWhole = Predicate.isTagged("Uint8Array");

const isPersonal = ({ body, headers }: HttpServerResponse.HttpServerResponse) =>
  isWhole(body) &&
  Option.exists(Headers.get(headers, "content-type"), (type) =>
    personal.test(type)
  );

const comesFromOwnSite = ({ headers }: HttpServerRequest.HttpServerRequest) =>
  Option.exists(Headers.get(headers, "sec-fetch-site"), (site) =>
    ownSite.test(site)
  );

const keepEncoding = (response: HttpServerResponse.HttpServerResponse) => {
  const { body, headers, status } = response;

  return isWhole(body) && Headers.has(headers, "content-encoding")
    ? HttpServerResponse.setBody(
        response,
        HttpBody.raw(
          new Response(body.body, { encodeBody: "manual", headers, status }),
          { contentType: body.contentType }
        )
      )
    : response;
};

const whiteSpace = Effect.gen(function* () {
  const { intBetween, randomBytes } = yield* SecureRandom.SecureRandom;
  const length = yield* intBetween(0, longestPadding);
  const bytes = yield* randomBytes(length);

  return bytes.map((byte) => blanks[byte % blanks.length] ?? 0);
});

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

        if (!isWhole(body)) {
          return response;
        }

        const padding = yield* whiteSpace;
        const padded = new Uint8Array(body.contentLength + padding.length);

        padded.set(body.body);

        padded.set(padding, body.contentLength);

        return response.pipe(
          HttpServerResponse.setBody(
            HttpBody.uint8Array(padded, body.contentType)
          ),
          HttpServerResponse.setHeader("content-encoding", encoding)
        );
      },
      Effect.provideService(SecureRandom.SecureRandom, random)
    ),
  } satisfies HttpPlatform.Compression;

  return (response: HttpServerResponse.HttpServerResponse) =>
    Effect.succeed(response).pipe(
      HttpMiddleware.compression({
        compressible: (type) => personal.test(type),
      }),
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
 * length. A stream is never compressed, because a change would wait for the next one.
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

        if (!isPersonal(response)) {
          return response;
        }

        const varied = HttpServerResponse.setHeader(
          response,
          "vary",
          Arr.join(
            [
              ...Option.toArray(Headers.get(response.headers, "vary")),
              "accept-encoding",
              "sec-fetch-site",
            ],
            ", "
          )
        );

        return comesFromOwnSite(request) ? yield* compressed(varied) : varied;
      })
  ),
  { global: true }
).pipe(Layer.provide(SecureRandom.layerWebCrypto));
