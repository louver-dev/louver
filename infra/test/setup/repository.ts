import * as NodeHttpClient from "@effect/platform-node/NodeHttpClient";
import * as NodeServices from "@effect/platform-node/NodeServices";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as ChildProcess from "effect/process/ChildProcess";
import * as ChildProcessSpawner from "effect/process/ChildProcessSpawner";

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
