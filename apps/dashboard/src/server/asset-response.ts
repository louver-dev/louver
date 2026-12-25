import * as Base64 from "effect/encoding/Base64";
import * as HttpServerResponse from "effect/http/HttpServerResponse";
import * as Option from "effect/Option";
import * as Record from "effect/Record";
import * as Result from "effect/Result";

import type { ClientFile } from "./client-files.ts";

const contentTypes: Readonly<Record<string, string>> = {
  css: "text/css; charset=utf-8",
  js: "text/javascript; charset=utf-8",
  svg: "image/svg+xml",
  woff2: "font/woff2",
};

/** Answers with a file of the browser app. Its name changes with its content, so browsers keep it. */
export const assetResponse = ({ isBase64, text }: ClientFile, name: string) => {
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

  return isBase64
    ? HttpServerResponse.uint8Array(
        Result.getOrThrow(Base64.decode(text)),
        options
      )
    : HttpServerResponse.text(text, options);
};
