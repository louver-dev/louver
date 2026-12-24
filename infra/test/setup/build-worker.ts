import * as NodeServices from "@effect/platform-node/NodeServices";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import { build } from "vite-plus";
import type { TestProject } from "vite-plus/test/node";

const root = `${import.meta.dirname}/../../../apps/worker`;

const buildWorker = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;

  yield* fs.remove(`${root}/dist/index.js`, { force: true });

  yield* Effect.promise(() => build({ logLevel: "error", root }));
}).pipe(Effect.provide(NodeServices.layer));

/** Builds the Worker that the tests run, and builds it again before a rerun in watch mode. After a failed rebuild, the tests find no Worker and fail. */
export const setup = (project: TestProject) => {
  project.onTestsRerun(() =>
    buildWorker.pipe(Effect.ignoreCause, Effect.runPromise)
  );

  return Effect.runPromise(buildWorker);
};
