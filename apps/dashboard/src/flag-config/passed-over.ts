import type { ServedVariantSchema } from "@louver/contracts/flag/evaluation";
import { evaluate } from "@louver/core/evaluate";
import type { EvaluationContext } from "@louver/core/ruleset/context";
import type { FlagConfig, Rule } from "@louver/core/ruleset/flag";
import type { Ruleset } from "@louver/core/ruleset/ruleset";
import * as Arr from "effect/Array";
import * as Rec from "effect/Record";

const answers = [
  { id: "fits", value: true },
  { id: "misses", value: false },
];

const nobody = { type: "variant", variant: "misses" } as const;

const fits = (
  rule: Pick<Rule, "conditions" | "id">,
  context: EvaluationContext,
  segments: Ruleset["segments"]
) => {
  const flag = {
    clientSide: false,
    fallthrough: nobody,
    offVariant: "misses",
    on: true,
    rules: [{ ...rule, serve: { type: "variant" as const, variant: "fits" } }],
    salt: "",
    targets: [],
    variants: answers,
  };

  const served = evaluate(
    { segments, flags: { flag }, version: 1 },
    "flag",
    context
  );

  return served.type === "served" && served.variant === "fits";
};

/**
 * The rules that fit somebody and still do not count for them, because the rule divides a kind that
 * the `context` has no key for. `isCertain` is false when that depends on a segment that is not in
 * `segments`, because it did not load.
 */
export const passedOver = (options: {
  readonly config: FlagConfig;
  readonly context: EvaluationContext;
  readonly reason: (typeof ServedVariantSchema.Type)["reason"];
  readonly segments: Ruleset["segments"];
}) => {
  const { config, context, reason, segments } = options;

  if (reason.type === "off" || reason.type === "target") {
    return { isCertain: true, rules: [] };
  }

  const tried =
    reason.type === "rule"
      ? Arr.takeWhile(config.rules, ({ id }) => id !== reason.rule)
      : config.rules;

  const found = Arr.flatMap(tried, ({ conditions, id, serve }, index) => {
    if (serve.type !== "rollout" || Rec.has(context, serve.kind)) {
      return [];
    }

    const known = Arr.filter(
      conditions,
      (condition) =>
        condition.type === "attribute" || Rec.has(segments, condition.segment)
    );

    return fits({ conditions: known, id }, context, segments)
      ? [
          {
            isCertain: known.length === conditions.length,
            kind: serve.kind,
            place: index + 1,
          },
        ]
      : [];
  });

  return {
    isCertain: Arr.every(found, ({ isCertain }) => isCertain),
    rules: Arr.filter(found, ({ isCertain }) => isCertain),
  };
};
