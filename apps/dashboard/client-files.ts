import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Base64 from "effect/encoding/Base64";
import * as Fn from "effect/Function";
import * as HttpPlatform from "effect/http/HttpPlatform";
import * as Layer from "effect/Layer";
import * as ManagedRuntime from "effect/ManagedRuntime";
import * as Predicate from "effect/Predicate";
import * as Record from "effect/Record";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import * as Str from "effect/String";
import { build } from "vite-plus";

import type { ClientFiles } from "./src/server/client-files.ts";
import type { dashboardClient as Contract } from "./types/vite.d.ts";

const root = import.meta.dirname;
const placeholder = `${root}/src/server/client-files.ts`;

const bytesOf = (content: string | Uint8Array) =>
  Predicate.isString(content) ? new TextEncoder().encode(content) : content;

const compressed = (content: string | Uint8Array, format: string) =>
  Effect.promise(() =>
    Stream.make(bytesOf(content)).pipe(
      Stream.toReadableStream,
      HttpPlatform.compressionTransformWeb(format),
      (body) => new Response(body).arrayBuffer()
    )
  ).pipe(Effect.map((buffer) => Base64.encode(new Uint8Array(buffer))));

const fileOf = (content: string | Uint8Array, name: string) =>
  Str.endsWith(".woff2")(name)
    ? Effect.succeed({ font: Base64.encode(content) })
    : Effect.all(
        {
          br: compressed(content, "brotli"),
          gzip: compressed(content, "gzip"),
        },
        { concurrency: "unbounded" }
      );

const buildClient = Effect.gen(function* () {
  const result = yield* Effect.promise(() =>
    build({
      root,
      build: { write: false },
      configFile: `${root}/vite.config.ts`,
      logLevel: "error",
    })
  );

  const files = Arr.flatMap(Arr.ensure(result), (built) =>
    "output" in built ? built.output : []
  );

  const contents = Fn.pipe(
    files,
    Arr.map(
      (file) =>
        [
          Str.replace("assets/", "")(file.fileName),
          file.type === "chunk" ? file.code : file.source,
        ] as const
    ),
    Record.fromEntries
  );

  const { "index.html": template = "", ...assets } = Record.remove(
    contents,
    "importmap.json"
  );

  return {
    assets: yield* Effect.all(Record.map(assets, fileOf), {
      concurrency: "unbounded",
    }),
    template: Predicate.isString(template) ? template : "",
  } satisfies ClientFiles;
});

const toJson = Schema.encodeEffect(Schema.fromJsonString(Schema.Unknown));

const runtime = ManagedRuntime.make(Layer.empty);

/** Builds the browser app of the dashboard into the server that uses this plugin. */
export const dashboardClient = (() => ({
  load: {
    filter: { id: placeholder },
    handler: () =>
      runtime.runPromise(
        buildClient.pipe(
          Effect.flatMap(toJson),
          Effect.map((files) => `export const clientFiles = ${files};`)
        )
      ),
  },
  name: "louver-dashboard-client",
})) satisfies typeof Contract;
