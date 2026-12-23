import { decide } from "~/evaluate/decide.ts";
import type { Evaluation, ServedFlags } from "~/evaluate/evaluation.ts";
import { own } from "~/evaluate/own.ts";
import type { EvaluationContext } from "~/ruleset/context.ts";
import type { Ruleset } from "~/ruleset/ruleset.ts";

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

export const evaluateClientSide: (
  ruleset: Ruleset,
  context: EvaluationContext
) => ServedFlags = (ruleset, context) => {
  const served = Object.entries(ruleset.flags).flatMap(([key, flag]) => {
    if (!flag.clientSide) {
      return [];
    }

    const evaluation = evaluate(ruleset, key, context);

    return evaluation.type === "served"
      ? [[key, evaluation.value] as const]
      : [];
  });

  return { flags: Object.fromEntries(served) };
};
