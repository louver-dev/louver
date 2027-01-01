import type { FlagDefinition } from "@louver/core/definition";
import type { AnyContext } from "@louver/core/description/any-context";
import type { ContextFor } from "@louver/core/description/context-for";
import type { Descriptions } from "@louver/core/description/description";
import { evaluateClientSide, valueFor } from "@louver/core/evaluate";
import type { ServedFlags } from "@louver/core/evaluation";
import type { WrittenContext } from "@louver/core/ruleset/context";
import { copyContext } from "@louver/core/ruleset/copy-context";
import type { Ruleset } from "@louver/core/ruleset/ruleset";
import type * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Equal from "effect/Equal";
import * as Stream from "effect/Stream";

/**
 * Reads the flags of one environment.
 *
 * @typeParam Described - The attributes of each kind, if the app described them.
 */
export interface FlagReader<
  Described extends Descriptions | undefined = undefined,
> {
  /** Returns the value of a flag for one user. Without `context`, it is the user from `withContext`. Louver reads `context` at the call, and not when the effect runs. It never fails: without flags, you get the default value. The first call waits for the flags, for at most 5 seconds. Later calls answer at once. Only with a `database`, and after a pause of more than a minute, one waits up to a second for newer flags. Run it before you start a transaction: if the database has only one connection, such as SQLite, the first call in a transaction waits 5 seconds and returns the default value. A kind or an attribute that is `undefined` counts as missing. */
  readonly get: <Value, Context extends AnyContext<Context> = WrittenContext>(
    flag: FlagDefinition<Value>,
    context?: ContextFor<Described, Context>
  ) => Effect.Effect<Value>;
  /** Emits the value of a flag for one user, and then each new value. Louver reads `context` at the call, and not when the stream runs. If your code is slower than the changes, it gets only the newest value. It never fails and never ends. With a `database`, Louver loads the flags again each time after `refreshSeconds` while somebody runs the stream, but at most once per second. All streams share these loads. */
  readonly changes: <
    Value,
    Context extends AnyContext<Context> = WrittenContext,
  >(
    flag: FlagDefinition<Value>,
    context?: ContextFor<Described, Context>
  ) => Stream.Stream<Value>;
  /** Returns the values of all flags with `clientSide: true` for one user. Louver reads `context` at the call, and not when the effect runs. Pass them to `createClient` of `@louver/js` or to `@louver/react` as `initial`, so that the first render is correct. */
  readonly forClient: <Context extends AnyContext<Context> = WrittenContext>(
    context?: ContextFor<Described, Context>
  ) => Effect.Effect<ServedFlags>;
}

/** Where the rules come from. */
export interface Source {
  /** Waits for the rules if there are none yet. */
  readonly ready: Effect.Effect<void>;
  /** Returns the newest rules. */
  readonly ruleset: () => Ruleset;
  /** Emits the newest rules, and then each new version. */
  readonly rulesets: Stream.Stream<Ruleset>;
}

/**
 * Reads flags from rules that change.
 *
 * @param source - Where the rules come from.
 * @param Visitor - The user to read flags for if a call does not name one.
 * @returns The functions to read flags. They read `context` at the call, and not when the effect runs.
 */
export const readerOf = (
  { ready, ruleset, rulesets }: Source,
  Visitor: Context.Reference<WrittenContext>
) => {
  const withUser = (context?: WrittenContext) =>
    context === undefined ? Visitor : Effect.succeed(copyContext(context));

  return {
    changes: <Value>(flag: FlagDefinition<Value>, context?: WrittenContext) =>
      Effect.map(withUser(context), (user) =>
        rulesets.pipe(
          Stream.map((rules) => valueFor(rules, flag, user)),
          Stream.changesWith((before, after) => Equal.equals(before, after))
        )
      ).pipe(Stream.unwrap),
    forClient: (context?: WrittenContext) =>
      Effect.zipWith(ready, withUser(context), (_, user) =>
        evaluateClientSide(ruleset(), user)
      ),
    get: <Value>(flag: FlagDefinition<Value>, context?: WrittenContext) =>
      Effect.zipWith(ready, withUser(context), (_, user) =>
        valueFor(ruleset(), flag, user)
      ),
  };
};
