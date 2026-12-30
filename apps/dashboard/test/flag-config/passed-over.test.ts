import { assert, describe, expect, it } from "@effect/vitest";
import type { Condition } from "@louver/core/ruleset/condition";
import type { FlagConfig } from "@louver/core/ruleset/flag";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";

import { passedOver } from "#dashboard/flag-config/passed-over.ts";
import {
  PersonSchema,
  anyConfig,
  contextFor,
  evaluateConfig,
} from "#test/setup/flag-config.ts";

const membersOf = (key: string) => ({
  excluded: [],
  included: [{ keys: [key], kind: "user" }],
  rules: [],
});

const segments = { beta: membersOf("ann"), staff: membersOf("bob") };

const reasonFor = (
  config: FlagConfig,
  context: ReturnType<typeof contextFor>
) => {
  const evaluation = evaluateConfig(config, context, segments);

  assert(evaluation.type === "served");

  return evaluation.reason;
};

const inBeta: Condition = { negate: false, segment: "beta", type: "segment" };

const fromGermany: Condition = {
  attribute: "country",
  kind: "user",
  negate: false,
  test: { operator: "in", values: ["DE"] },
  type: "attribute",
};

const organizationsWho = (conditions: readonly Condition[]) =>
  ({
    fallthrough: { type: "variant", variant: "off" },
    offVariant: "off",
    on: true,
    rules: [
      {
        conditions,
        id: "r1",
        serve: {
          kind: "organization",
          split: [{ variant: "on", weight: 100_000 }],
          type: "rollout",
        },
      },
    ],
    targets: [],
  }) satisfies FlagConfig;

describe(passedOver, () => {
  it.effect.prop(
    "names the rule that decides as soon as the key is there",
    { config: anyConfig, person: PersonSchema },
    ({ config, person }) =>
      Effect.sync(() => {
        const context = contextFor(config, {
          ...person,
          organization: Option.none(),
          user: Option.orElse(person.user, () => Option.some("ann" as const)),
        });

        const reason = reasonFor(config, context);
        const { rules } = passedOver({ config, context, reason, segments });

        const withKey = reasonFor(config, {
          ...context,
          organization: { key: "nobody" },
        });

        const expected = Option.match(Arr.head(rules), {
          onNone: () => (reason.type === "rule" ? reason.rule : undefined),
          onSome: ({ place }) => config.rules[place - 1]?.id,
        });

        expect(withKey.type === "rule" ? withKey.rule : undefined).toBe(
          expected
        );
      }),
    { arbitrary: { runs: 500 } }
  );

  it.each([
    { conditions: [], country: "FR", isCertain: true, places: [1] },
    { conditions: [fromGermany], country: "DE", isCertain: true, places: [1] },
    { conditions: [fromGermany], country: "FR", isCertain: true, places: [] },
    { conditions: [inBeta], country: "FR", isCertain: false, places: [] },
    {
      conditions: [inBeta, fromGermany],
      country: "FR",
      isCertain: true,
      places: [],
    },
  ])(
    "finds $places for $conditions and $country without the segments",
    ({ conditions, country, isCertain, places }) => {
      const found = passedOver({
        config: organizationsWho(conditions),
        context: { user: { country, key: "ann" } },
        reason: { rollout: false, type: "fallthrough" },
        segments: {},
      });

      expect(found.isCertain).toBe(isCertain);
      expect(Arr.map(found.rules, ({ place }) => place)).toStrictEqual(places);
    }
  );
});
