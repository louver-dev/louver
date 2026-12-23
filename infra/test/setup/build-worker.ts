import * as Effect from "effect/Effect";
import { build } from "vite-plus";

const buildWorker = Effect.promise(() =>
  build({
    logLevel: "error",
    root: `${import.meta.dirname}/../../../apps/worker`,
  })
).pipe(Effect.asVoid);

/** Builds the Worker that both platforms run. */
export const setup = () => Effect.runPromise(buildWorker);
