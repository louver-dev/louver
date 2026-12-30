import { assert, describe, it } from "@effect/vitest";
import {
  FlagConfigSchema,
  VariantsSchema,
  segmentsIn,
} from "@louver/contracts/ruleset/flag";
import { RulesetSchema } from "@louver/contracts/ruleset/ruleset";
import type {
  AttributeCondition,
  Condition,
} from "@louver/core/ruleset/condition";
import type { Flag } from "@louver/core/ruleset/flag";
import type { Serve } from "@louver/core/ruleset/serve";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

import {
  checkout,
  issuesOf,
  on,
  rollout,
  rulesetWith,
} from "#test/setup/ruleset.ts";

const gone = { type: "variant", variant: "gone" } satisfies Serve;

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

describe(RulesetSchema, () => {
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
        rules: [
          { conditions: [], id: "one", serve: gone },
          { conditions: [], id: "split", serve: rollout(["gone", 100_000]) },
        ],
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
        'at ["flags"]["checkout"]["rules"][1]["serve"]["split"][0]["variant"]',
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
      const found = yield* issuesOf(rulesetWith(flag));

      assert.deepStrictEqual(found, issues);
    })
  );

  it.effect.each<[string, Partial<Flag>, string]>([
    [
      "a context key with two targets",
      {
        targets: [
          { keys: ["u1"], kind: "user", variant: "off" },
          { keys: ["u2", "u1"], kind: "user", variant: "on" },
        ],
      },
      '["targets"][1]["keys"][1]',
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

  it.effect("rejects ids, kinds and attributes that no app can use", () =>
    Effect.gen(function* () {
      const issues = yield* issuesOf(
        rulesetWith({
          rules: [
            {
              conditions: [{ ...isPro, attribute: "", kind: "a b" }],
              id: "",
              serve: on,
            },
          ],
          salt: "",
          targets: [{ keys: [""], kind: "a b", variant: "on" }],
          variants: [...checkout.variants, { id: "a b", value: 1 }],
        })
      );

      const places = [
        '["targets"][0]["kind"]',
        '["targets"][0]["keys"][0]',
        '["rules"][0]["id"]',
        '["rules"][0]["conditions"][0]["kind"]',
        '["rules"][0]["conditions"][0]["attribute"]',
        '["salt"]',
        '["variants"][2]["id"]',
      ];

      assert.includeMembers(
        issues,
        Arr.map(places, (place) => `at ["flags"]["checkout"]${place}`)
      );
    })
  );
});

describe(FlagConfigSchema, () => {
  it.effect("rejects repeated rules and targets without a ruleset", () =>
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

const nested = (levels: number) =>
  Arr.reduce(Arr.range(1, levels), 1, (inner: Schema.Json, level) =>
    level % 2 === 0 ? [inner] : { inner }
  );

const messageFor = (levels: number) =>
  Schema.decodeEffect(VariantsSchema)([
    { id: "on", value: nested(levels) },
  ]).pipe(
    Effect.match({
      onFailure: ({ message }) => message,
      onSuccess: () => "valid",
    })
  );

describe(VariantsSchema, () => {
  it.effect("a value has at most 32 levels", () =>
    Effect.gen(function* () {
      const atLimit = yield* messageFor(32);
      const overLimit = yield* messageFor(33);

      assert.strictEqual(atLimit, "valid");

      assert.strictEqual(
        overLimit,
        'the value has more than 32 levels of objects and arrays\n  at [0]["value"]'
      );
    })
  );
});

describe(segmentsIn, () => {
  it("names each segment once", () => {
    const inBeta = {
      negate: false,
      segment: "beta",
      type: "segment",
    } satisfies Condition;

    assert.deepStrictEqual(
      segmentsIn({
        rules: [
          { conditions: [isPro, inBeta], id: "pro", serve: on },
          { conditions: [inBeta], id: "all", serve: on },
        ],
      }),
      ["beta"]
    );
  });
});
