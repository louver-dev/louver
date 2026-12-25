import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Base64 from "effect/encoding/Base64";
import * as Fn from "effect/Function";
import * as Layer from "effect/Layer";
import * as ManagedRuntime from "effect/ManagedRuntime";
import * as Predicate from "effect/Predicate";
import * as Record from "effect/Record";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";
import { build } from "vite-plus";

import type { ClientFile, ClientFiles } from "./src/server/client-files.ts";
import type { dashboardClient as Contract } from "./types/vite.d.ts";

const root = import.meta.dirname;
const placeholder = `${root}/src/server/client-files.ts`;

const textOf = (content: string | Uint8Array) =>
  Predicate.isString(content) ? content : new TextDecoder().decode(content);

const buildClient = Effect.gen(function* () {
  const result = yield* Effect.promise(() =>
    build({
      root,
      build: { write: false },
      configFile: `${root}/vite.config.ts`,
      logLevel: "error",
    })
  );

  const files = Fn.pipe(
    Arr.ensure(result),
    Arr.flatMap((built) => ("output" in built ? built.output : [])),
    Arr.map((output) => {
      const isBase64 = Str.endsWith(".woff2")(output.fileName);
      const content = output.type === "chunk" ? output.code : output.source;

      const file: ClientFile = {
        isBase64,
        text: isBase64 ? Base64.encode(content) : textOf(content),
      };

      return [Str.replace("assets/", "")(output.fileName), file] as const;
    }),
    Record.fromEntries
  );

  const { "index.html": page, ...assets } = files;

  return { assets, template: page?.text ?? "" } satisfies ClientFiles;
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
