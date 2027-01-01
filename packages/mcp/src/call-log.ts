import * as McpSchema from "effect/ai/McpSchema";
import * as Cause from "effect/Cause";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Option from "effect/Option";
import * as Ref from "effect/Ref";
import * as Schema from "effect/Schema";

/** What a log entry says about the call of a tool. */
export interface Notes {
  readonly environmentId?: string;
  readonly failure?: string;
  readonly flagId?: string;
  readonly projectId?: string;
  readonly segmentId?: string;
}

class CurrentNotes extends Context.Service<CurrentNotes, Ref.Ref<Notes>>()(
  "@louver/mcp/call-log/CurrentNotes"
) {}

const isRefused = Schema.is(Schema.Struct({ isError: Schema.Literal(true) }));

const isDefect = Schema.is(
  Schema.Struct({
    _meta: Schema.Struct({
      [McpSchema.TOOL_ERROR_META_KEY]: Schema.Struct({
        kind: Schema.Literal("internal"),
      }),
    }),
  })
);

const resultOf = (exit: Exit.Exit<unknown, unknown>) => {
  if (Exit.hasDies(exit) || (Exit.isSuccess(exit) && isDefect(exit.value))) {
    return { outcome: "defect" };
  }

  if (Exit.isSuccess(exit)) {
    return { outcome: isRefused(exit.value) ? "refused" : "success" };
  }

  return Cause.hasInterruptsOnly(exit.cause)
    ? { outcome: "interrupted" }
    : { failure: Cause.prettyErrors(exit.cause)[0]?.name, outcome: "failure" };
};

/**
 * Adds fields to the log entry of the tool that runs.
 *
 * @param notes - The ids of what the tool is about, or the name of the failure. A key from the input does not belong here, because an assistant can send anything.
 * @returns An effect that does nothing outside of `logCall`.
 */
export const note = (notes: Notes) =>
  Effect.flatMap(
    Effect.serviceOption(CurrentNotes),
    Option.match({
      onNone: () => Effect.void,
      onSome: Ref.update((all) => ({ ...all, ...notes })),
    })
  );

const writeEntry = Effect.fnUntraced(function* (
  name: string,
  notes: Ref.Ref<Notes>,
  exit: Exit.Exit<unknown, unknown>
) {
  const noted = yield* Ref.get(notes);
  const result = resultOf(exit);
  const log = result.outcome === "success" ? Effect.logInfo : Effect.logWarning;

  yield* log(`The assistant called ${name}: ${result.outcome}`).pipe(
    Effect.annotateLogs({ tools: [{ ...noted, ...result, name }] })
  );
});

/**
 * Logs the call of a tool, with its outcome and all that `note` added.
 *
 * @param name - The name of the tool.
 * @returns A function that takes the call.
 */
export const logCall =
  (name: string) =>
  <A, E, R>(call: Effect.Effect<A, E, R>) =>
    Effect.flatMap(Ref.make<Notes>({}), (notes) =>
      call.pipe(
        Effect.provideService(CurrentNotes, notes),
        Effect.onExit((exit) => writeEntry(name, notes, exit))
      )
    );
