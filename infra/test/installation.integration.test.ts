import { assert, layer as withLayer } from "@effect/vitest";
import { NameSchema } from "@louver/contracts/text";
import { noLimits } from "@louver/contracts/user/access-limits";
import { EmailSchema } from "@louver/contracts/user/user";
import { setUpOwner, setupCodeIn } from "@louver/worker/test-app";
import { openAssistant } from "@louver/worker/test-assistant";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as HttpStatus from "effect/http/HttpStatus";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import * as Predicate from "effect/Predicate";
import * as ChildProcess from "effect/process/ChildProcess";
import * as ChildProcessSpawner from "effect/process/ChildProcessSpawner";
import * as Queue from "effect/Queue";
import * as Redacted from "effect/Redacted";
import * as Stream from "effect/Stream";

import { Platform, repository } from "#test/setup/repository.ts";

const address = /ready at (?<url>http:\S+)/u;

withLayer(Platform, { excludeTestServices: true })((it) => {
  it.effect(
    "Alchemy starts an installation that can be set up and that sends mails",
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
              env: {
                ALCHEMY_TELEMETRY_DISABLED: "1",
                HOME: home,
                MAIL_FROM: "louver@example.com",
              },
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

        const { href, origin } = new URL(url);
        const setupCodes = yield* Queue.unbounded<Redacted.Redacted>();

        yield* firstInLines(setupCodeIn).pipe(
          Effect.flatMap((code) =>
            Queue.offer(setupCodes, Redacted.make(code))
          ),
          Effect.forkScoped
        );

        const { rpc } = yield* setUpOwner({ href, origin, setupCodes });

        const { secret } = yield* rpc("accessTokens.create", {
          expiresAt: Option.none(),
          limits: noLimits,
          name: NameSchema.make("The assistant"),
        });

        const { isMailed } = yield* rpc("users.create", {
          email: EmailSchema.make("ada@example.com"),
          language: "en",
          name: NameSchema.make("Ada"),
          owner: false,
        });

        const assistant = yield* openAssistant(origin);
        const callStatus = yield* assistant.call(secret);

        assert.strictEqual(callStatus, HttpStatus.fromLiteral("Ok"));

        assert.isTrue(isMailed);
      }),
    60_000
  );
});
