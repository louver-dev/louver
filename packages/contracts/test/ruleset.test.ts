import { assert, describe, it } from "@effect/vitest";
import { FlagConfigSchema } from "@louver/contracts/flag";
import { RulesetSchema } from "@louver/contracts/ruleset";
import type { AttributeCondition } from "@louver/core/condition";
import type { Flag } from "@louver/core/flag";
import type { Serve } from "@louver/core/serve";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

import { validRuleset } from "./setup/arbitraries.ts";

const decodeRuleset = Schema.decodeUnknownEffect(RulesetSchema, {
  errors: "all",
  onExcessProperty: "error",
});

const encodeRuleset = Schema.encodeEffect(RulesetSchema);

const on = { type: "variant", variant: "on" } satisfies Serve;
const gone = { type: "variant", variant: "gone" } satisfies Serve;

const rollout = (...split: readonly (readonly [string, number])[]) =>
  ({
    kind: "user",
    split: split.map(([variant, weight]) => ({ variant, weight })),
    type: "rollout",
  }) satisfies Serve;

const checkout = {
  clientSide: true,
  fallthrough: rollout(["on", 10_000], ["off", 90_000]),
  offVariant: "off",
  on: true,
  rules: [],
  salt: "checkout",
  targets: [],
  variants: [
    { id: "on", value: true },
    { id: "off", value: false },
  ],
} satisfies Flag;

const rulesetWith = (flag: Partial<Flag>) => ({
  flags: { checkout: { ...checkout, ...flag } },
  segments: { staff: { excluded: [], included: [], rules: [] } },
  version: 1,
});

const isPro = {
  attribute: "plan",
  kind: "user",
  negate: false,
  test: { operator: "in", values: ["pro"] },
  type: "attribute",
} satisfies AttributeCondition;

const ruleWith = (condition: Partial<AttributeCondition>) => ({
  rules: [{ conditions: [{ ...isPro, ...condition }], id: "pro", serve: on }],
});

const issuesOf = (ruleset: typeof RulesetSchema.Encoded) =>
  decodeRuleset(ruleset).pipe(
    Effect.flip,
    Effect.map(({ message }) => message.split("\n").map((line) => line.trim()))
  );

describe(RulesetSchema, () => {
  it.effect.prop(
    "gives the same ruleset after encoding and decoding",
    { ruleset: validRuleset },
    ({ ruleset }) =>
      Effect.gen(function* () {
        const encoded = yield* encodeRuleset(ruleset);

        assert.deepStrictEqual(yield* decodeRuleset(encoded), ruleset);
      })
  );

  it.effect.each<[string, Partial<Flag>, string[]]>([
    [
      "a flag without variants",
      { variants: [] },
      [
        "Expected a value with a length of at least 1",
        'at ["flags"]["checkout"]["variants"]',
      ],
    ],
    [
      "two variants with one id",
      { variants: [...checkout.variants, { id: "on", value: 1 }] },
      [
        'variant "on" already exists',
        'at ["flags"]["checkout"]["variants"][2]["id"]',
      ],
    ],
    [
      "a missing variant in every place that serves one",
      {
        fallthrough: rollout(["on", 10_000], ["gone", 90_000]),
        offVariant: "gone",
        rules: [{ conditions: [], id: "all", serve: gone }],
        targets: [{ keys: [], kind: "user", variant: "gone" }],
      },
      [
        'variant "gone" does not exist',
        'at ["flags"]["checkout"]["offVariant"]',
        'variant "gone" does not exist',
        'at ["flags"]["checkout"]["targets"][0]["variant"]',
        'variant "gone" does not exist',
        'at ["flags"]["checkout"]["rules"][0]["serve"]["variant"]',
        'variant "gone" does not exist',
        'at ["flags"]["checkout"]["fallthrough"]["split"][1]["variant"]',
      ],
    ],
    [
      "weights that do not add up",
      { fallthrough: rollout(["on", 10_000], ["off", 89_999]) },
      [
        "weights add up to 99999, not 100000",
        'at ["flags"]["checkout"]["fallthrough"]["split"]',
      ],
    ],
    [
      "a rollout that names a variant twice",
      { fallthrough: rollout(["on", 10_000], ["off", 1], ["on", 89_999]) },
      [
        'variant "on" is already in this rollout',
        'at ["flags"]["checkout"]["fallthrough"]["split"][2]["variant"]',
      ],
    ],
    [
      "two rules with one id",
      {
        rules: [
          { conditions: [], id: "all", serve: on },
          { conditions: [], id: "all", serve: on },
        ],
      },
      [
        'rule "all" already exists',
        'at ["flags"]["checkout"]["rules"][1]["id"]',
      ],
    ],
    [
      "a condition on a segment that is only an inherited property",
      {
        rules: [
          { conditions: [], id: "all", serve: on },
          {
            conditions: [
              { negate: false, segment: "staff", type: "segment" },
              { negate: true, segment: "constructor", type: "segment" },
            ],
            id: "segment",
            serve: on,
          },
        ],
      },
      [
        'segment "constructor" does not exist',
        'at ["flags"]["checkout"]["rules"][1]["conditions"][1]["segment"]',
      ],
    ],
  ])("rejects %s and names the place", ([, flag, issues]) =>
    Effect.gen(function* () {
      assert.deepStrictEqual(yield* issuesOf(rulesetWith(flag)), issues);
    })
  );

  it.effect.each<[string, Partial<Flag>, string]>([
    ["an empty salt", { salt: "" }, '["salt"]'],
    [
      "an empty rule id",
      { rules: [{ conditions: [], id: "", serve: on }] },
      '["rules"][0]["id"]',
    ],
    [
      "a variant id with a space",
      { variants: [...checkout.variants, { id: "a b", value: 1 }] },
      '["variants"][2]["id"]',
    ],
    [
      "a target kind with a space",
      { targets: [{ keys: ["u1"], kind: "a b", variant: "on" }] },
      '["targets"][0]["kind"]',
    ],
    [
      "an empty target key",
      { targets: [{ keys: [""], kind: "user", variant: "on" }] },
      '["targets"][0]["keys"][0]',
    ],
    [
      "a context key with two targets",
      {
        targets: [
          { keys: ["u1"], kind: "user", variant: "off" },
          { keys: ["u1"], kind: "organization", variant: "on" },
          { keys: ["u2", "u1"], kind: "user", variant: "on" },
        ],
      },
      '["targets"][2]["keys"][1]',
    ],
    [
      "a condition kind with a space",
      ruleWith({ kind: "a b" }),
      '["rules"][0]["conditions"][0]["kind"]',
    ],
    [
      "an empty attribute name",
      ruleWith({ attribute: "" }),
      '["rules"][0]["conditions"][0]["attribute"]',
    ],
    [
      "a condition without values, which matches everyone when negated",
      ruleWith({ test: { operator: "in", values: [] } }),
      '["rules"][0]["conditions"][0]["test"]["values"]',
    ],
    [
      "a text condition without values",
      ruleWith({ test: { operator: "endsWith", values: [] } }),
      '["rules"][0]["conditions"][0]["test"]["values"]',
    ],
    [
      "an empty text, which every string contains",
      ruleWith({ test: { operator: "contains", values: ["@a.com", ""] } }),
      '["rules"][0]["conditions"][0]["test"]["values"][1]',
    ],
    [
      "a missing segment",
      {
        rules: [
          {
            conditions: [{ negate: false, segment: "gone", type: "segment" }],
            id: "segment",
            serve: on,
          },
        ],
      },
      '["rules"][0]["conditions"][0]["segment"]',
    ],
    [
      "a missing variant in the rollout of a rule",
      {
        rules: [
          { conditions: [], id: "all", serve: rollout(["gone", 100_000]) },
        ],
      },
      '["rules"][0]["serve"]["split"][0]["variant"]',
    ],
    [
      "a negative weight",
      { fallthrough: rollout(["on", 100_001], ["off", -1]) },
      '["fallthrough"]["split"][1]["weight"]',
    ],
    [
      "weights above 100 %",
      { fallthrough: rollout(["on", 100_000], ["off", 1]) },
      '["fallthrough"]["split"]',
    ],
  ])("rejects %s", ([, flag, place]) =>
    Effect.gen(function* () {
      const issues = yield* issuesOf(rulesetWith(flag));

      assert.include(issues, `at ["flags"]["checkout"]${place}`);
    })
  );

  it.effect("rejects a segment key with a space", () =>
    Effect.gen(function* () {
      const segments = {
        "a b": { excluded: [], included: [], rules: [] },
      };

      assert.include(
        yield* issuesOf({ ...rulesetWith({}), segments }),
        'at ["segments"]["a b"]'
      );
    })
  );

  it.effect.each(["0", "New.checkout_flow-2", "a".repeat(128)])(
    "accepts the flag key %s",
    (key) =>
      Effect.gen(function* () {
        const ruleset = { ...rulesetWith({}), flags: { [key]: checkout } };

        assert.deepStrictEqual(yield* decodeRuleset(ruleset), ruleset);
      })
  );

  it.effect.each(["", "-a", "a b", "é", "a\n", "__proto__", "a".repeat(129)])(
    "rejects the flag key %j instead of dropping the flag",
    (key) =>
      Effect.gen(function* () {
        const flags = Object.fromEntries([[key, checkout]]);

        const [issue] = yield* issuesOf({ ...rulesetWith({}), flags });

        assert.match(issue ?? "", /^Expected a key of 1 to 128 letters/u);
      })
  );
});

describe(FlagConfigSchema, () => {
  it.effect("rejects repeated rules and targets on its own", () =>
    Effect.gen(function* () {
      const all = { conditions: [], id: "all", serve: on };
      const u1 = { keys: ["u1"], kind: "user", variant: "on" };

      const { message } = yield* Schema.decodeEffect(FlagConfigSchema, {
        errors: "all",
      })({ ...checkout, rules: [all, all], targets: [u1, u1] }).pipe(
        Effect.flip
      );

      assert.include(message, 'rule "all" already exists');
      assert.include(message, "this user already has a target");
    })
  );
});
