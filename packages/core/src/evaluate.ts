import type { EvaluationContext } from "#core/context.ts";
import { decide } from "#core/decide.ts";
import type { Evaluation } from "#core/evaluation.ts";
import type { Json } from "#core/flag.ts";
import { own } from "#core/own.ts";
import type { Ruleset } from "#core/ruleset.ts";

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
) => Readonly<Record<string, Json>> = (ruleset, context) => {
  const served = Object.entries(ruleset.flags).flatMap(([key, flag]) => {
    if (!flag.clientSide) {
      return [];
    }

    const evaluation = evaluate(ruleset, key, context);

    return evaluation.type === "served"
      ? [[key, evaluation.value] as const]
      : [];
  });

  return { __proto__: null, ...Object.fromEntries(served) };
};
