import * as NodeServices from "@effect/platform-node/NodeServices";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as ChildProcess from "effect/process/ChildProcess";
import * as ChildProcessSpawner from "effect/process/ChildProcessSpawner";
import type { TestProject } from "vite-plus/test/node";

import { repository } from "./repository.ts";

const buildWorker = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;

  yield* fs.remove(`${repository}/apps/worker/dist/index.js`, { force: true });

  yield* spawner
    .exitCode(
      ChildProcess.make("vp", ["build", "apps/worker", "--logLevel=error"], {
        cwd: repository,
        env: { NODE_ENV: "production" },
        extendEnv: true,
        stderr: "inherit",
      })
    )
    .pipe(
      Effect.filterOrFail(
        (exitCode) => exitCode === 0,
        () => "The Worker cannot be built."
      )
    );
}).pipe(Effect.provide(NodeServices.layer));

/** Builds the Worker for production, and builds it again before a rerun in watch mode. After a failed rebuild, the tests find no Worker and fail. */
export const setup = (project: TestProject) => {
  project.onTestsRerun(() =>
    buildWorker.pipe(Effect.ignoreCause, Effect.runPromise)
  );

  return Effect.runPromise(buildWorker);
};
