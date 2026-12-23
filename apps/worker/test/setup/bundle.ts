import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import { build } from "vite-plus";

const Bundle = Schema.Struct({
  output: Schema.Tuple([Schema.Struct({ code: Schema.String })]),
});

/** The code of the Worker, built with the settings of `vite.config.ts`. */
export const bundle = Effect.promise(() =>
  build({
    build: { write: false },
    logLevel: "silent",
    root: `${import.meta.dirname}/../..`,
  })
).pipe(
  Effect.flatMap(Schema.decodeUnknownEffect(Bundle)),
  Effect.map(({ output: [{ code }] }) => code)
);
