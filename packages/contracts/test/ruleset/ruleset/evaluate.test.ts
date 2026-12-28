import { assert, describe, it } from "@effect/vitest";
import {
  evaluate,
  evaluateClientSide,
  updateClientSide,
} from "@louver/core/evaluate";
import type { Evaluation } from "@louver/core/evaluation";
import type {
  AttributeCondition,
  Condition,
} from "@louver/core/ruleset/condition";
import type { Flag } from "@louver/core/ruleset/flag";
import type { Ruleset } from "@louver/core/ruleset/ruleset";
import type { KeyList } from "@louver/core/ruleset/segment";
import type { Serve } from "@louver/core/ruleset/serve";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Equal from "effect/Equal";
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

const forBeta = {
  clientSide: true,
  fallthrough: { type: "variant", variant: "out" },
  offVariant: "out",
  on: true,
  rules: [
    {
      conditions: [{ negate: false, segment: "beta", type: "segment" }],
      id: "beta",
      serve: { type: "variant", variant: "in" },
    },
  ],
  salt: "beta",
  targets: [],
  variants: [
    { id: "in", value: true },
    { id: "out", value: false },
  ],
} satisfies Flag;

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
    "brings a client to the new flags with only the changes",
    {
      context: ContextSchema,
      hasNewFlag: Schema.Boolean,
      hasNewSegment: Schema.Boolean,
      newer: validRuleset,
      older: validRuleset,
    },
    ({ context, hasNewFlag, hasNewSegment, newer, older }) =>
      Effect.sync(() => {
        const { checkout } = older.flags;

        const before = {
          ...older,
          flags: { checkout, forBeta, removed: checkout, search: checkout },
        };

        const after = {
          ...older,
          flags: {
            added: newer.flags.checkout,
            search: hasNewFlag ? newer.flags.checkout : checkout,
            checkout,
            forBeta,
          },
          segments: {
            ...older.segments,
            beta: (hasNewSegment ? newer : older).segments.beta,
          },
        };

        const had = evaluateClientSide(before, context).flags;

        const { flags, removed = Record.keys(had) } = updateClientSide(
          before,
          after,
          context
        ) ?? { flags: {}, removed: [] };

        assert.deepStrictEqual(
          {
            ...Record.filter(had, (_, key) => !Arr.contains(removed, key)),
            ...flags,
          },
          evaluateClientSide(after, context).flags
        );
      })
  );

  it.effect.prop(
    "tells a client only of flags that it has or gets",
    {
      clientSide: Schema.Tuple([Schema.Boolean, Schema.Boolean]),
      context: ContextSchema,
      newer: validRuleset,
      older: validRuleset,
    },
    ({ clientSide: [wasClientSide, isClientSide], context, newer, older }) =>
      Effect.sync(() => {
        const rulesetWith = (
          { flags: { checkout }, ...ruleset }: typeof older,
          clientSide: boolean
        ) => ({ ...ruleset, flags: { checkout: { ...checkout, clientSide } } });

        const before = rulesetWith(older, wasClientSide);
        const after = rulesetWith(newer, isClientSide);
        const had = evaluateClientSide(before, context);
        const has = evaluateClientSide(after, context);

        const expected = isClientSide
          ? { ...has, removed: [] }
          : { flags: {}, removed: Record.keys(had.flags) };

        assert.deepStrictEqual(
          updateClientSide(before, after, context),
          Equal.equals(had, has) ? undefined : expected
        );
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
