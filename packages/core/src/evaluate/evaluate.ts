import type { EvaluationContext } from "../ruleset/context.ts";
import type { Json } from "../ruleset/flag.ts";
import type { Ruleset } from "../ruleset/ruleset.ts";
import { changedFlags } from "./changed-flags.ts";
import { decide } from "./decide.ts";
import type { Evaluation, ServedFlags } from "./evaluation.ts";
import { own } from "./own.ts";

export const evaluate: (
  ruleset: Ruleset,
  flagKey: string,
  context: EvaluationContext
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

/** What a ruleset serves to one context. */
export interface ClientSideAnswer {
  readonly ruleset: Ruleset;
  readonly served: ServedFlags;
}

const clientValue = (
  ruleset: Ruleset,
  key: string,
  context: EvaluationContext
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

const evaluateAgain = (
  ruleset: Ruleset,
  context: EvaluationContext,
  last: ClientSideAnswer
) => {
  const before = last.served.flags;

  const changes = changedFlags(last.ruleset, ruleset).flatMap((key) => {
    const value = clientValue(ruleset, key, context);

    return isSame(own(before, key), value) ? [] : [{ key, value }];
  });

  if (changes.length === 0) {
    return last.served;
  }

  const removed = new Set(
    changes.flatMap(({ key, value }) => (value === undefined ? [key] : []))
  );

  const kept =
    removed.size === 0
      ? before
      : Object.fromEntries(
          Object.entries(before).filter(([key]) => !removed.has(key))
        );

  return { flags: { ...kept, ...Object.fromEntries(servedOf(changes)) } };
};

/** Evaluates all flags for clients. Pass the last answer for the same context to evaluate only what changed since then. If each flag still has the same value, you get the last answer back. */
export const evaluateClientSide: (
  ruleset: Ruleset,
  context: EvaluationContext,
  last?: ClientSideAnswer
) => ServedFlags = (ruleset, context, last) =>
  last === undefined
    ? {
        flags: Object.fromEntries(
          servedOf(
            Object.keys(ruleset.flags).map((key) => ({
              key,
              value: clientValue(ruleset, key, context),
            }))
          )
        ),
      }
    : evaluateAgain(ruleset, context, last);
