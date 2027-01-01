import type { FlagDefinition } from "@louver/core/definition";
import { evaluate, evaluateClientSide } from "@louver/core/evaluate";
import type { ServedFlags } from "@louver/core/evaluation";
import type { WrittenContext } from "@louver/core/ruleset/context";
import type { Ruleset } from "@louver/core/ruleset/ruleset";

import type { AnyContext } from "#js/any-context.ts";

import type { ContextFor } from "./context.ts";
import type { Descriptions } from "./description.ts";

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
 * @returns The functions to read flags. Each waits for `ready` first.
 */
export const readerOf = ({
  ready,
  ruleset,
}: {
  readonly ready: () => Promise<void>;
  readonly ruleset: () => Ruleset;
}) => ({
  forClient: async (context?: WrittenContext) => {
    await ready();

    return evaluateClientSide(ruleset(), context ?? {});
  },
  get: async <Value>(flag: FlagDefinition<Value>, context?: WrittenContext) => {
    await ready();

    const evaluation = evaluate(ruleset(), flag.key, context ?? {});

    const value =
      evaluation.type === "served" ? flag.parse(evaluation.value) : undefined;

    if (value === undefined) {
      return flag.default;
    }

    return value;
  },
});
