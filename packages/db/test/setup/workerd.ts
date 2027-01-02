import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";
import { Miniflare, convertV4MiniflareOptions } from "miniflare";
import { build } from "vite-plus";

const Bundle = Schema.Struct({
  output: Schema.Tuple([Schema.Struct({ code: Schema.String })]),
});

const bundle = (entry: string) =>
  Effect.promise(() =>
    build({
      build: {
        rolldownOptions: { external: /^node:/u },
        ssr: entry,
        write: false,
      },
      configFile: false,
      logLevel: "silent",
      ssr: { noExternal: true, target: "webworker" },
    })
  ).pipe(Effect.flatMap(Schema.decodeUnknownEffect(Bundle)));

/** Runs a test by its name in a new Durable Object. Returns an empty string, or the error if the test fails. To run it in the Durable Object of another test, pass the name of that one as `object`. */
export class Workerd extends Context.Service<Workerd>()(
  "@louver/db/test/setup/workerd",
  {
    make: Effect.fnUntraced(function* (entry: string) {
      const {
        output: [{ code }],
      } = yield* bundle(entry);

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

      return (test: string, object = test) => {
        const target = objects.getByName(object);
        const parameters = new URLSearchParams({ test }).toString();

        return Effect.promise(() =>
          target.fetch(`https://louver/?${parameters}`)
        ).pipe(
          Effect.flatMap((response) => Effect.promise(() => response.text()))
        );
      };
    }),
  }
) {
  /** `entry` is the path of a file that exports a class with the name `Louver`. Create the class with `durableObject`. */
  static readonly layer = (entry: string) =>
    Layer.effect(this, this.make(entry));
}
