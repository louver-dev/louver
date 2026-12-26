import * as Effect from "effect/Effect";
import * as Base64 from "effect/encoding/Base64";
import * as Fn from "effect/Function";
import * as HttpBody from "effect/http/HttpBody";
import * as HttpMiddleware from "effect/http/HttpMiddleware";
import * as HttpPlatform from "effect/http/HttpPlatform";
import * as HttpServerResponse from "effect/http/HttpServerResponse";
import * as HttpStatus from "effect/http/HttpStatus";
import * as Option from "effect/Option";
import * as Record from "effect/Record";
import * as Result from "effect/Result";
import * as Stream from "effect/Stream";

import type { ClientFiles } from "./client-files.ts";

const contentTypes: Readonly<Record<string, string>> = {
  css: "text/css; charset=utf-8",
  js: "text/javascript; charset=utf-8",
  svg: "image/svg+xml",
  woff2: "font/woff2",
};

const encodings: HttpPlatform.Compression["algorithms"] = new Set([
  "br",
  "gzip",
]);

const contentOf = Fn.flow(Base64.decode, Result.getOrThrow);

const decompressed = (gzip: string) =>
  Stream.fromReadableStream({
    evaluate: () =>
      new Blob([Uint8Array.from(contentOf(gzip))])
        .stream()
        .pipeThrough(new DecompressionStream("gzip")),
    onError: Fn.identity,
  });

/**
 * Answers with the file `name` of the browser app, in the best form that the browser accepts. Its name
 * changes with its content, so browsers keep it. A name without a file is not found.
 */
export const assetResponse = Effect.fnUntraced(function* (
  assets: ClientFiles["assets"],
  name: string
) {
  const file = Option.getOrUndefined(Record.get(assets, name));

  if (file === undefined) {
    return HttpServerResponse.empty({
      status: HttpStatus.fromLiteral("NotFound"),
    });
  }

  const extension = /(?<=\.)\w+$/u.exec(name)?.[0] ?? "";

  const options = {
    contentType: Record.get(contentTypes, extension).pipe(
      Option.getOrElse(() => "application/octet-stream")
    ),
    headers: {
      "cache-control": "public, max-age=31536000, immutable",
      "x-content-type-options": "nosniff",
    },
  };

  if ("font" in file) {
    return HttpServerResponse.uint8Array(contentOf(file.font), options);
  }

  const platform = yield* HttpPlatform.HttpPlatform;

  return yield* HttpServerResponse.stream(
    decompressed(file.gzip),
    options
  ).pipe(
    Effect.succeed,
    HttpMiddleware.compression(),
    Effect.provideService(HttpPlatform.HttpPlatform, {
      ...platform,
      compression: {
        algorithms: encodings,
        compressResponse: (response, encoding) =>
          response.pipe(
            HttpServerResponse.setBody(
              HttpBody.uint8Array(
                contentOf(encoding === "br" ? file.br : file.gzip),
                options.contentType
              )
            ),
            HttpServerResponse.setHeaders({
              "content-encoding": encoding,
              vary: "accept-encoding",
            }),
            Effect.succeed
          ),
      },
    })
  );
});
