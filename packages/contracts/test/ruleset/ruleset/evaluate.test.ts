import { assert, describe, it } from "@effect/vitest";
import { evaluate } from "@louver/core/evaluate";
import type { Evaluation } from "@louver/core/evaluation";
import type { Serve } from "@louver/core/ruleset/serve";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

import { ContextSchema, validRuleset } from "../../setup/arbitraries.ts";

const HalfSchema = Schema.Int.check(
  Schema.isBetween({ maximum: 50_000, minimum: 0 })
);

const rollout = (first: number) =>
  ({
    kind: "user",
    split: [
      { variant: "first", weight: first },
      { variant: "rest", weight: 100_000 - first },
    ],
    type: "rollout",
  }) satisfies Serve;

const servedBy = (evaluation: Evaluation) =>
  evaluation.type === "served"
    ? { id: evaluation.variant, value: evaluation.value }
    : evaluation;

const variantAt = (first: number, salt: string, key: string) => {
  const flag = {
    salt,
    clientSide: false,
    fallthrough: rollout(first),
    offVariant: "rest",
    on: true,
    rules: [],
    targets: [],
    variants: ["first", "rest"].map((id) => ({ id, value: id })),
  };

  const evaluation = evaluate(
    { flags: { checkout: flag }, segments: {}, version: 1 },
    "checkout",
    { user: { key } }
  );

  return evaluation.type === "served" ? evaluation.variant : evaluation.error;
};

describe("evaluate with valid rulesets", () => {
  it.effect.prop(
    "always serves a variant of the flag with its value, the same one each time",
    { context: ContextSchema, ruleset: validRuleset },
    ({ context, ruleset }) =>
      Effect.sync(() => {
        const evaluation = evaluate(ruleset, "checkout", context);
        const served = servedBy(evaluation);

        const variant = ruleset.flags.checkout.variants.find(
          ({ id }) => "id" in served && id === served.id
        );

        assert.deepStrictEqual(served, variant);
        assert.deepStrictEqual(
          evaluate(ruleset, "checkout", context),
          evaluation
        );
      })
  );

  it.effect.prop(
    "serves the off variant of every flag that is off",
    { context: ContextSchema, ruleset: validRuleset },
    ({ context, ruleset }) =>
      Effect.sync(() => {
        const flag = { ...ruleset.flags.checkout, on: false };

        const evaluation = evaluate(
          { ...ruleset, flags: { checkout: flag } },
          "checkout",
          context
        );

        assert.deepInclude(evaluation, {
          reason: { type: "off" },
          variant: flag.offVariant,
        });
      })
  );

  it.effect.prop(
    "keeps every key in the first variant when its weight grows",
    {
      growth: HalfSchema,
      key: Schema.NonEmptyString,
      salt: Schema.String,
      weight: HalfSchema,
    },
    ({ growth, key, salt, weight }) =>
      Effect.sync(() => {
        assert.notDeepEqual(
          [variantAt(weight, salt, key), variantAt(weight + growth, salt, key)],
          ["first", "rest"]
        );
      })
  );
});
