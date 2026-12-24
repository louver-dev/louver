import { assert, describe, it } from "@effect/vitest";
import { RulesetSchema } from "@louver/contracts/ruleset";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

import { validRuleset } from "../setup/arbitraries.ts";
import {
  decodeRuleset,
  checkout,
  rulesetWith,
  issuesOf,
} from "../setup/ruleset.ts";

const encodeRuleset = Schema.encodeEffect(RulesetSchema);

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
