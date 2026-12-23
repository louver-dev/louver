import { assert, layer as withLayer } from "@effect/vitest";
import { Effect, FileSystem, Path, Predicate, Queue, Stream } from "effect";
import { ChildProcess, ChildProcessSpawner } from "effect/process";

import { isSetUp, setUp } from "./setup/first-user.ts";
import { BuiltWorker, repository } from "./setup/repository.ts";

const address = /ready at (?<url>http:\S+)/u;

withLayer(BuiltWorker, { excludeTestServices: true, timeout: "1 minute" })(
  (it) => {
    it.effect(
      "Alchemy starts an installation that can be set up",
      () =>
        Effect.gen(function* () {
          const files = yield* FileSystem.FileSystem;
          const path = yield* Path.Path;
          const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
          const home = yield* files.makeTempDirectoryScoped();

          const { all } = yield* spawner.spawn(
            ChildProcess.make(
              path.join(repository, "infra/node_modules/.bin/alchemy"),
              [
                "dev",
                path.join(import.meta.dirname, "setup/local.run.ts"),
                "--no-input",
              ],
              {
                cwd: home,
                env: { ALCHEMY_TELEMETRY_DISABLED: "1", HOME: home },
                extendEnv: true,
              }
            )
          );

          const lines = yield* all.pipe(
            Stream.decodeText,
            Stream.splitLines,
            Stream.toQueue({ capacity: "unbounded" })
          );

          const url = yield* Queue.take(lines).pipe(
            Effect.map((line) => address.exec(line)?.groups?.["url"]),
            Effect.repeat({ while: Predicate.isUndefined })
          );

          yield* setUp(url);

          assert.isTrue(yield* isSetUp(url));
        }),
      60_000
    );
  }
);
