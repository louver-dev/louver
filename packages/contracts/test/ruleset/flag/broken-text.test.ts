import { assert, describe, it } from "@effect/vitest";
import { FlagSchema } from "@louver/contracts/ruleset/flag";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";

import {
  checkout,
  isPro,
  issuesOf,
  on,
  rulesetWith,
} from "#test/setup/ruleset.ts";

describe(FlagSchema, () => {
  it.effect.each(["a\0b", "a\uD83D"])(
    "refuses %j everywhere, because a `jsonb` column cannot store it",
    (text) =>
      Effect.gen(function* () {
        const issues = yield* issuesOf(
          rulesetWith({
            rules: [
              {
                conditions: [
                  { ...isPro, attribute: text },
                  { ...isPro, test: { operator: "in", values: [text] } },
                  { ...isPro, test: { operator: "contains", values: [text] } },
                ],
                id: text,
                serve: on,
              },
            ],
            salt: text,
            targets: [{ keys: [text], kind: "user", variant: "on" }],
            variants: [
              ...checkout.variants,
              { id: "text", value: { texts: [text] } },
              { id: "name", value: { [text]: 1 } },
            ],
          })
        );

        const places = [
          '["targets"][0]["keys"][0]',
          '["rules"][0]["id"]',
          '["rules"][0]["conditions"][0]["attribute"]',
          '["rules"][0]["conditions"][1]["test"]["values"][0]',
          '["rules"][0]["conditions"][2]["test"]["values"][0]',
          '["salt"]',
          '["variants"][2]["value"]',
          '["variants"][3]["value"]',
        ];

        assert.includeMembers(
          issues,
          Arr.map(places, (place) => `at ["flags"]["checkout"]${place}`)
        );
      })
  );
});
