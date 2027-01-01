import type { FlagDefinition } from "@louver/core/definition";
import type { AnyContext } from "@louver/core/description/any-context";
import type { ContextFor } from "@louver/core/description/context-for";
import type { Descriptions } from "@louver/core/description/description";
import { evaluateClientSide, valueFor } from "@louver/core/evaluate";
import type { ServedFlags } from "@louver/core/evaluation";
import type { WrittenContext } from "@louver/core/ruleset/context";
import { copyContext } from "@louver/core/ruleset/copy-context";
import type { Ruleset } from "@louver/core/ruleset/ruleset";

/**
 * Reads the flags of one environment.
 *
 * @typeParam Described - The attributes of each kind, if the app described them.
 */
export interface FlagReader<Described extends Descriptions | undefined> {
  /** Returns the value of a flag for one user. It never fails: without flags, you get the default value. The first call waits for the flags, for at most 5 seconds. Later calls answer at once. Only with a `database`, and after a pause of more than a minute, one waits up to a second for newer flags. All calls share a value that is an object or a list, so do not change it. A kind or an attribute that is `undefined` counts as missing. */
  readonly get: <Value, Context extends AnyContext<Context> = WrittenContext>(
    flag: FlagDefinition<Value>,
    context?: ContextFor<Described, Context>
  ) => Promise<Value>;
  /** Returns the values of all flags with `clientSide: true` for one user. Pass them to `createClient` or to React as `initial`, so that the first render is correct. */
  readonly forClient: <Context extends AnyContext<Context> = WrittenContext>(
    context?: ContextFor<Described, Context>
  ) => Promise<ServedFlags>;
}

/**
 * Reads flags from rules that change.
 *
 * @param source - `ready` returns an `arrival` only if a call has to wait for the rules.
 * @returns The functions to read flags. They read the context at the call, also if they have to wait.
 */
export const readerOf = ({
  ready,
  ruleset,
}: {
  readonly ready: () => { readonly arrival?: Promise<boolean> };
  readonly ruleset: () => Ruleset;
}) => {
  const read = async <Result>(
    context: WrittenContext | undefined,
    evaluate: (rules: Ruleset, user: WrittenContext) => Result
  ) => {
    const user = context ?? {};
    const { arrival } = ready();

    if (arrival === undefined) {
      return evaluate(ruleset(), user);
    }

    const userNow = copyContext(user);

    await arrival;

    return evaluate(ruleset(), userNow);
  };

  return {
    forClient: async (context?: WrittenContext) =>
      await read(context, evaluateClientSide),
    get: async <Value>(flag: FlagDefinition<Value>, context?: WrittenContext) =>
      await read(context, (rules, user) => valueFor(rules, flag, user)),
  };
};
