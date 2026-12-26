import { setupCodeIn } from "@louver/worker/test-app";
import * as Effect from "effect/Effect";
import * as ChildProcess from "effect/process/ChildProcess";
import * as ChildProcessSpawner from "effect/process/ChildProcessSpawner";
import * as Queue from "effect/Queue";
import * as Redacted from "effect/Redacted";
import * as Result from "effect/Result";
import * as Stream from "effect/Stream";
import type { StartedTestContainer } from "testcontainers";

/** The setup codes in the log of a container, oldest first. A code can arrive after the server answers its first request, so wait for it. */
export const setupCodesOf = Effect.fnUntraced(function* (
  container: Pick<StartedTestContainer, "getId">
) {
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
  const codes = yield* Queue.unbounded<Redacted.Redacted>();

  const { all } = yield* spawner.spawn(
    ChildProcess.make("docker", ["logs", "--follow", container.getId()])
  );

  yield* all.pipe(
    Stream.decodeText,
    Stream.splitLines,
    Stream.filterMap((line) =>
      Result.fromNullishOr(setupCodeIn(line), () => line)
    ),
    Stream.runForEach((code) => Queue.offer(codes, Redacted.make(code))),
    Effect.forkScoped
  );

  return codes;
});
