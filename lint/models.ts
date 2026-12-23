import * as NodeRuntime from "@effect/platform-node/NodeRuntime";
import * as NodeServices from "@effect/platform-node/NodeServices";
import * as Console from "effect/Console";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as ChildProcess from "effect/process/ChildProcess";
import * as ChildProcessSpawner from "effect/process/ChildProcessSpawner";
import * as Runtime from "effect/Runtime";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";

class ModelsFailed extends Schema.TaggedError<
  ModelsFailed,
  { readonly brand: unique symbol }
>()("ModelsFailed", {
  tool: Schema.String,
}) {
  override readonly [Runtime.errorReported] = false;
}

export interface Checker {
  readonly args: (models: readonly string[]) => string[];
  readonly extension: string;
  readonly passed: (output: string, models: readonly string[]) => boolean;
  readonly tool: string;
}

const checkModels = Effect.fnUntraced(function* (checker: Checker) {
  const { args, extension, passed, tool } = checker;
  const fs = yield* FileSystem.FileSystem;
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;

  const models = yield* fs.glob([
    `**/*${extension}`,
    "!**/node_modules/**",
    "!.{agents,claude,codex}/**",
  ]);

  if (models.length === 0) {
    return yield* Console.log(`No *${extension} models yet.`);
  }

  const child = yield* spawner.spawn(
    ChildProcess.make(`node_modules/.bin/${tool}`, args(models))
  );

  const output = yield* child.all.pipe(Stream.decodeText(), Stream.mkString);
  const exitCode = yield* child.exitCode;

  yield* Console.log(output);

  return yield* exitCode === 0 && passed(output, models)
    ? Effect.void
    : new ModelsFailed({ tool });
}, Effect.scoped);

export const runChecker = (checker: Checker) => {
  NodeRuntime.runMain(
    checkModels(checker).pipe(Effect.provide(NodeServices.layer))
  );
};
