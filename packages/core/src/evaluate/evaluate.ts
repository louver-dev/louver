import type { FlagDefinition } from "#core/definition/definition.ts";
import type { Json } from "#core/json.ts";
import { own } from "#core/own.ts";
import type { WrittenContext } from "#core/ruleset/context.ts";
import type { Ruleset } from "#core/ruleset/ruleset.ts";

import { changedFlags } from "./changed-flags.ts";
import { decide } from "./decide.ts";
import type { Evaluation, ServedFlags, ServedUpdate } from "./evaluation.ts";

export const evaluate: (
  ruleset: Ruleset,
  flagKey: string,
  context: WrittenContext
) => Evaluation = (ruleset, flagKey, context) => {
  const flag = own(ruleset.flags, flagKey);

  if (flag === undefined) {
    return { error: "flagNotFound", type: "notServed" };
  }

  const { reason, variant: id } = decide(flag, ruleset.segments, context);
  const variant = flag.variants.find((candidate) => candidate.id === id);

  return variant === undefined
    ? { error: "variantNotFound", type: "notServed" }
    : { reason, type: "served", value: variant.value, variant: variant.id };
};

/**
 * Reads the value of a flag for one user.
 *
 * @returns The value, or the default value if Louver has none or if it does not match the definition.
 */
export const valueFor = <Value>(
  ruleset: Ruleset,
  flag: FlagDefinition<Value>,
  context: WrittenContext
) => {
  const evaluation = evaluate(ruleset, flag.key, context);

  const value =
    evaluation.type === "served" ? flag.parse(evaluation.value) : undefined;

  if (value === undefined) {
    return flag.default;
  }

  return value;
};

const clientValue = (
  ruleset: Ruleset,
  key: string,
  context: WrittenContext
) => {
  const evaluation =
    own(ruleset.flags, key)?.clientSide === true
      ? evaluate(ruleset, key, context)
      : undefined;

  return evaluation?.type === "served" ? evaluation.value : undefined;
};

const servedOf = (
  answers: readonly {
    readonly key: string;
    readonly value: Json | undefined;
  }[]
) =>
  answers.flatMap(({ key, value }) =>
    value === undefined ? [] : [[key, value] as const]
  );

const isSame = (left: Json | undefined, right: Json | undefined) =>
  left === right || JSON.stringify(left) === JSON.stringify(right);

/** Evaluates all flags for clients. */
export const evaluateClientSide: (
  ruleset: Ruleset,
  context: WrittenContext
) => ServedFlags = (ruleset, context) => ({
  flags: Object.fromEntries(
    servedOf(
      Object.keys(ruleset.flags).map((key) => ({
        key,
        value: clientValue(ruleset, key, context),
      }))
    )
  ),
});

/** Finds what a client with the flags of `before` needs to get the flags of `after`. If each flag still has the same value, there is no update. A client never sees the key of a flag that it did not have. If more flags are gone than the new ruleset has, you get all flags, because they are shorter than a list of what is gone. */
export const updateClientSide: (
  before: Ruleset,
  after: Ruleset,
  context: WrittenContext
) => ServedUpdate | undefined = (before, after, context) => {
  const changes = changedFlags(before, after).flatMap((key) => {
    const value = clientValue(after, key, context);

    return isSame(clientValue(before, key, context), value)
      ? []
      : [{ key, value }];
  });

  const removed = changes.flatMap(({ key, value }) =>
    value === undefined ? [key] : []
  );

  if (removed.length > Object.keys(after.flags).length) {
    return evaluateClientSide(after, context);
  }

  return changes.length === 0
    ? undefined
    : { flags: Object.fromEntries(servedOf(changes)), removed };
};
