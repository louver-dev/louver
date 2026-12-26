import { assert, layer as withLayer } from "@effect/vitest";
import { setupCodeIn } from "@louver/worker/test-app";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as HttpClient from "effect/http/HttpClient";
import * as Path from "effect/Path";
import * as Predicate from "effect/Predicate";
import * as ChildProcess from "effect/process/ChildProcess";
import * as ChildProcessSpawner from "effect/process/ChildProcessSpawner";
import * as Queue from "effect/Queue";
import * as Redacted from "effect/Redacted";
import * as Stream from "effect/Stream";

import {
  answerSetup,
  connectAssistant,
  owner,
  password,
} from "./setup/first-user.ts";
import { Platform, repository } from "./setup/repository.ts";

const address = /ready at (?<url>http:\S+)/u;

withLayer(Platform, { excludeTestServices: true })((it) => {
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

        const firstInLines = (find: (line: string) => string | undefined) =>
          Queue.take(lines).pipe(
            Effect.map(find),
            Effect.repeat({ while: Predicate.isUndefined })
          );

        const url = yield* firstInLines(
          (line) => address.exec(line)?.groups?.["url"]
        );

        yield* HttpClient.get(`${url}/health`);

        const code = yield* firstInLines(setupCodeIn);

        const token = yield* answerSetup(url, [
          owner.name,
          owner.email,
          Redacted.value(password),
          code,
          "",
        ]);

        assert.strictEqual(yield* connectAssistant(url, token), "louver");
      }),
    60_000
  );
});
