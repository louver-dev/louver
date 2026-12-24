import * as Console from "effect/Console";
import * as Effect from "effect/Effect";
import * as Runtime from "effect/Runtime";
import * as Schema from "effect/Schema";

/** The command already printed the reason. */
export class CommandFailed extends Schema.TaggedError<
  CommandFailed,
  { readonly brand: unique symbol }
>()("CommandFailed", {}) {
  override readonly [Runtime.errorReported] = false;
}

/** Prints the reason and stops the command. */
export const failWith = (reason: string) =>
  Effect.andThen(Console.error(reason), new CommandFailed());
