import { assert, describe, it } from "@effect/vitest";
import {
  RulesetSchema,
  RulesetUpdateSchema,
} from "@louver/contracts/ruleset/ruleset";
import type { AttributeTest } from "@louver/core/ruleset/condition";
import type { Ruleset } from "@louver/core/ruleset/ruleset";
import * as Effect from "effect/Effect";
import * as Record from "effect/Record";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";

import { validRuleset } from "#test/setup/arbitraries.ts";
import {
  checkout,
  decodeRuleset,
  issuesOf,
  on,
  rollout,
  rulesetWith,
} from "#test/setup/ruleset.ts";

const conditionWith = (test: AttributeTest) =>
  ({
    test,
    attribute: "Plan name",
    kind: "user",
    negate: false,
    type: "attribute",
  }) as const;

const everything = {
  flags: {
    "0": { ...checkout, clientSide: false, on: false },
    "New.checkout_flow-2": {
      ...checkout,
      fallthrough: rollout(["on", 0], ["off", 100_000]),
      rules: [
        {
          conditions: [
            conditionWith({ operator: "exists" }),
            conditionWith({ operator: "in", values: ["", 1, true] }),
            conditionWith({ operator: "contains", values: [" pro"] }),
            conditionWith({ operator: "lessThan", value: -1.5 }),
            { negate: true, segment: "staff", type: "segment" },
          ],
          id: "first rule",
          serve: on,
        },
        { conditions: [], id: "second rule", serve: on },
      ],
      targets: [
        { keys: ["ü 1", "u2"], kind: "user", variant: "off" },
        { keys: ["ü 1"], kind: "organization", variant: "on" },
      ],
    },
    [Str.repeat("a", 128)]: checkout,
  },
  segments: {
    staff: {
      excluded: [{ keys: ["u1"], kind: "user" }],
      included: [{ keys: ["u1"], kind: "organization" }],
      rules: [{ conditions: [conditionWith({ operator: "exists" })] }],
    },
  },
  version: 1,
} satisfies Ruleset;

describe(RulesetSchema, () => {
  it.effect("accepts every kind of target, rule, condition and segment", () =>
    Effect.gen(function* () {
      const accepted = yield* decodeRuleset(everything);

      assert.deepStrictEqual(accepted, everything);
    })
  );

  it.effect.prop(
    "gives the same ruleset after encoding and decoding",
    { ruleset: validRuleset },
    ({ ruleset }) =>
      Effect.gen(function* () {
        const encoded = yield* Schema.encodeEffect(RulesetSchema)(ruleset);
        const decoded = yield* decodeRuleset(encoded);

        assert.deepStrictEqual(decoded, ruleset);
      })
  );

  it.effect.each([
    "",
    "-a",
    "a b",
    "é",
    "a\n",
    "__proto__",
    Str.repeat("a", 129),
  ])(
    "rejects a flag or segment with the key %j instead of dropping it",
    (key) =>
      Effect.gen(function* () {
        const { segments, ...ruleset } = rulesetWith({});

        const [ofFlag] = yield* issuesOf({
          ...ruleset,
          flags: Record.fromEntries([[key, checkout]]),
          segments,
        });

        const [ofSegment] = yield* issuesOf({
          ...ruleset,
          segments: Record.fromEntries([[key, segments.staff]]),
        });

        assert.match(ofFlag, /^Expected a key of 1 to 128 letters/u);

        assert.match(ofSegment, /^Expected a key of 1 to 128 letters/u);
      })
  );
});

describe(RulesetUpdateSchema, () => {
  it.effect("rejects complete rules that use an unknown segment", () =>
    Effect.gen(function* () {
      const { message } = yield* Schema.decodeEffect(RulesetUpdateSchema)({
        ...everything,
        segments: {},
      }).pipe(Effect.flip);

      assert.include(message, 'segment "staff" does not exist');
    })
  );
});
