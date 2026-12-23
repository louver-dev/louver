import { fileURLToPath } from "node:url";

import { Context, Effect, Layer, Schema } from "effect";
import { Miniflare, convertV4MiniflareOptions } from "miniflare";
import { build } from "vite-plus";

const Bundle = Schema.Struct({
  output: Schema.Tuple([Schema.Struct({ code: Schema.String })]),
});

const bundle = Effect.promise(() =>
  build({
    build: {
      rolldownOptions: { external: /^node:/u },
      ssr: fileURLToPath(new URL("durable-object.ts", import.meta.url)),
      write: false,
    },
    configFile: false,
    logLevel: "silent",
    ssr: { noExternal: true, target: "webworker" },
  })
).pipe(Effect.flatMap(Schema.decodeUnknownEffect(Bundle)));

export class Workerd extends Context.Service<Workerd>()(
  "@louver/db/test/setup/workerd",
  {
    make: Effect.gen(function* () {
      const {
        output: [{ code }],
      } = yield* bundle;

      const miniflare = yield* Effect.acquireRelease(
        Effect.sync(
          () =>
            new Miniflare(
              convertV4MiniflareOptions({
                compatibilityDate: "2026-12-01",
                compatibilityFlags: ["nodejs_compat"],
                durableObjects: {
                  LOUVER: { className: "Louver", useSQLite: true },
                },
                modules: [
                  { contents: code, path: "worker.js", type: "ESModule" },
                ],
              })
            )
        ),
        (running) => Effect.promise(() => running.dispose())
      );

      const objects = yield* Effect.promise(() =>
        miniflare.getDurableObjectNamespace("LOUVER")
      );

      return (test: string) =>
        Effect.promise(() =>
          objects
            .getByName(test)
            .fetch(
              `https://louver/?${new URLSearchParams({ test }).toString()}`
            )
        ).pipe(
          Effect.flatMap((response) => Effect.promise(() => response.text()))
        );
    }),
  }
) {
  static readonly layer = Layer.effect(this, this.make);
}
