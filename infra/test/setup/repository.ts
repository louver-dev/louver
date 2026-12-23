import { NodeHttpClient, NodeServices } from "@effect/platform-node";
import { Effect, Layer } from "effect";
import { ChildProcess, ChildProcessSpawner } from "effect/process";

/** The root folder of the repository. */
export const repository = new URL("../../../", import.meta.url).pathname;

/** Runs a command and returns what it prints. */
export const outputOf = Effect.fnUntraced(function* (
  command: string,
  args: readonly string[]
) {
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;

  return yield* spawner.string(
    ChildProcess.make(command, args, { cwd: repository }),
    { includeStderr: true }
  );
});

/** Builds the Worker that both platforms run. */
export const BuiltWorker = Layer.effectDiscard(
  outputOf("vp", ["build", "apps/worker"])
).pipe(Layer.provideMerge([NodeHttpClient.layerUndici, NodeServices.layer]));
