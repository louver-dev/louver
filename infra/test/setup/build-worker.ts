import * as Effect from "effect/Effect";
import { build } from "vite-plus";
import type { TestProject } from "vite-plus/test/node";

const buildWorker = Effect.promise(() =>
  build({
    logLevel: "error",
    root: `${import.meta.dirname}/../../../apps/worker`,
  })
).pipe(Effect.asVoid);

/** Builds the Worker that the tests run, and builds it again before a rerun in watch mode. */
export const setup = (project: TestProject) => {
  project.onTestsRerun(() => Effect.runPromise(buildWorker));

  return Effect.runPromise(buildWorker);
};
