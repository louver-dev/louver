import { NodeHttpClient, NodeServices } from "@effect/platform-node";
import { Effect, Layer } from "effect";
import { ChildProcess, ChildProcessSpawner } from "effect/process";

/** The root folder of the repository. */
export const repository = `${import.meta.dirname}/../../..`;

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

export const Platform = Layer.merge(
  NodeHttpClient.layerUndici,
  NodeServices.layer
);
