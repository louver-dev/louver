import * as Effect from "effect/Effect";
import * as ChildProcess from "effect/process/ChildProcess";
import * as ChildProcessSpawner from "effect/process/ChildProcessSpawner";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";

class CommandFailed extends Schema.TaggedError<
  CommandFailed,
  { readonly brand: unique symbol }
>()("CommandFailed", { message: Schema.String }) {}

const textOf = <E>(stream: Stream.Stream<Uint8Array, E>) =>
  stream.pipe(Stream.decodeText(), Stream.mkString);

export const run = Effect.fnUntraced(
  function* (command: string) {
    const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
    const [tool = "", ...args] = command.split(" ");

    const child = yield* spawner.spawn(
      ChildProcess.make(`node_modules/.bin/${tool}`, args)
    );

    const [stdout, stderr, exitCode] = yield* Effect.all(
      [textOf(child.stdout), textOf(child.stderr), child.exitCode],
      { concurrency: "unbounded" }
    );

    return exitCode === 0 && stdout.trim() !== ""
      ? stdout
      : yield* new CommandFailed({
          message: `${command} ended with exit code ${exitCode}.\n${stderr}${stdout}`,
        });
  },
  Effect.scoped,
  Effect.orDie
);

export const runJson = <A>(
  schema: Schema.ConstraintDecoder<A>,
  command: string
) =>
  run(command).pipe(
    Effect.flatMap(Schema.decodeEffect(Schema.fromJsonString(schema)))
  );
