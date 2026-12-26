import { assert, describe, it } from "@effect/vitest";
import { evaluate } from "@louver/core/evaluate";
import type { Evaluation } from "@louver/core/evaluation";
import type {
  AttributeCondition,
  Condition,
} from "@louver/core/ruleset/condition";
import type { Ruleset } from "@louver/core/ruleset/ruleset";
import type { KeyList } from "@louver/core/ruleset/segment";
import type { Serve } from "@louver/core/ruleset/serve";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Record from "effect/Record";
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
    variants: Arr.map(["first", "rest"], (id) => ({ id, value: id })),
  };

  const evaluation = evaluate(
    { flags: { checkout: flag }, segments: {}, version: 1 },
    "checkout",
    { user: { key } }
  );

  return evaluation.type === "served" ? evaluation.variant : evaluation.error;
};

const strangers = Arr.makeBy(100, (index) => `stranger ${index}`);

const crowded = <List extends KeyList>(lists: readonly List[]) =>
  Arr.map(lists, (list) => ({ ...list, keys: [...strangers, ...list.keys] }));

const crowdedAttribute = (condition: AttributeCondition) =>
  condition.test.operator === "in"
    ? {
        ...condition,
        test: {
          ...condition.test,
          values: [...strangers, ...condition.test.values],
        },
      }
    : condition;

const crowdedCondition = (condition: Condition) =>
  condition.type === "attribute" ? crowdedAttribute(condition) : condition;

const withLongLists = ({ flags, segments, ...ruleset }: Ruleset) => ({
  ...ruleset,
  flags: Record.map(flags, (flag) => ({
    ...flag,
    rules: Arr.map(flag.rules, (rule) => ({
      ...rule,
      conditions: Arr.map(rule.conditions, (condition) =>
        crowdedCondition(condition)
      ),
    })),
    targets: crowded(flag.targets),
  })),
  segments: Record.map(segments, ({ excluded, included, rules }) => ({
    excluded: crowded(excluded),
    included: crowded(included),
    rules: Arr.map(rules, ({ conditions }) => ({
      conditions: Arr.map(conditions, (condition) =>
        crowdedAttribute(condition)
      ),
    })),
  })),
});

describe("evaluate with valid rulesets", () => {
  it.effect.prop(
    "gives the same answer when a hundred others are on every list",
    { context: ContextSchema, ruleset: validRuleset },
    ({ context, ruleset }) =>
      Effect.sync(() => {
        assert.deepStrictEqual(
          evaluate(withLongLists(ruleset), "checkout", context),
          evaluate(ruleset, "checkout", context)
        );
      })
  );

  it.effect.prop(
    "always serves a variant of the flag with its value, the same one each time",
    { context: ContextSchema, ruleset: validRuleset },
    ({ context, ruleset }) =>
      Effect.sync(() => {
        const evaluation = evaluate(ruleset, "checkout", context);
        const served = servedBy(evaluation);

        assert.deepInclude(ruleset.flags.checkout.variants, served);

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
