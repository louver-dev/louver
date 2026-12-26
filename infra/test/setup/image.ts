import { assert } from "@effect/vitest";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as ChildProcess from "effect/process/ChildProcess";
import * as ChildProcessSpawner from "effect/process/ChildProcessSpawner";
import * as Str from "effect/String";
import type { TestContainer } from "testcontainers";

import { Platform, repository } from "./repository.ts";

/** The id of the image that `infra/docker/Dockerfile` builds from this checkout. Test files run at the same time, so each one needs its own tag: Docker can delete an image when another build takes its tag. */
export class Image extends Context.Service<Image, string>()(
  "@louver/infra/test/setup/image"
) {
  static readonly layer = (tag: string) =>
    Layer.effect(
      this,
      Effect.gen(function* () {
        const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;

        const id = yield* spawner.string(
          ChildProcess.make(
            "docker",
            [
              "build",
              "--quiet",
              "--file=infra/docker/Dockerfile",
              `--tag=louver:${tag}`,
              ".",
            ],
            { cwd: repository, stderr: "inherit" }
          )
        );

        assert.match(id, /^sha256:/u);

        return Str.trim(id);
      })
    ).pipe(Layer.provideMerge(Platform));
}

/** Starts a container that stops when the scope closes. */
export const startContainer = (container: TestContainer) =>
  Effect.acquireRelease(
    Effect.promise(() => container.start()),
    (running) => Effect.promise(() => running.stop())
  );
