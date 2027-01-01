import { it } from "@fast-check/vitest";
import { deleteUser, lookalikes } from "@louver/core/change/delete-user";
import { changeSegment } from "@louver/core/change/segment-steps";
import { evaluate } from "@louver/core/evaluate";
import type { AttributeTest } from "@louver/core/ruleset/condition";
import { rulesetOf } from "@louver/core/saved";
import type { Arbitrary } from "fast-check";
import {
  array,
  boolean,
  constant,
  constantFrom,
  oneof,
  record,
  subarray,
  uniqueArray,
} from "fast-check";
import { describe, expect } from "vite-plus/test";

import { changeCheckout, savedAfter } from "#test/setup/changes.ts";

const gone = { attributes: ["userId"], key: "7", kind: "user" };

const keys = subarray(["7", "77", "ada"], { minLength: 1 });

const isOneOf = oneof(
  constant(["7"]),
  subarray(["7", 7, "77", 77, "ada"], { minLength: 1 })
).map((values) => ({ operator: "in", values }) as const);

const isLike = constantFrom<AttributeTest[]>(
  { operator: "contains", values: ["7"] },
  { operator: "startsWith", values: ["7", "a"] },
  { operator: "exists" }
);

const inSegment = record({
  negate: boolean(),
  segment: constant("testers"),
  type: constant("segment"),
});

const stepsWith = (test: Arbitrary<AttributeTest>, kind: Arbitrary<string>) => {
  const lists = array(record({ keys, kind }), { maxLength: 2 });

  const condition = record({
    test,
    kind,
    attribute: constantFrom("key", "userId"),
    negate: boolean(),
    type: constant("attribute"),
  });

  const sizes = { maxLength: 3, minLength: 1 };

  return record({
    excluded: lists,
    included: lists,
    targets: uniqueArray(record({ keys, kind }), {
      maxLength: 2,
      selector: (list) => list.kind,
    }),
    flagRules: array(array(oneof(condition, inSegment), sizes), sizes),
    segmentRules: array(array(condition, sizes), sizes),
  }).map(({ excluded, flagRules, included, segmentRules, targets }) => [
    changeSegment("testers", (segment) => ({
      ...segment,
      excluded,
      included,
      rules: segmentRules.map((conditions) => ({ conditions })),
    })),
    changeCheckout({
      on: true,
      rules: flagRules.map((conditions, index) => ({
        conditions,
        id: `rule-${index}`,
        serve: { type: "variant", variant: "off" },
      })),
      targets: targets.map((list) => ({ ...list, variant: "off" })),
    }),
  ]);
};

const others = oneof(
  constant({ team: { key: "7", userId: 7 } }),
  constant({ user: { key: "ben" } }),
  record({
    user: record({
      key: constantFrom("77", "ada", "ben"),
      userId: constantFrom<(number | string | string[])[]>(
        "77",
        "ben",
        77,
        [],
        ["ada", "ben"]
      ),
    }),
  })
);

describe(deleteUser, () => {
  it.prop([
    stepsWith(oneof(isOneOf, isLike), constantFrom("user", "team")),
    others,
  ])(
    "gives everyone else the same value for the same reason",
    (steps, context) => {
      const before = rulesetOf(savedAfter(...steps));
      const after = rulesetOf(savedAfter(...steps, deleteUser(gone)));

      expect(evaluate(after, "checkout", context)).toStrictEqual(
        evaluate(before, "checkout", context)
      );
    }
  );

  it.prop([stepsWith(isOneOf, constant("user"))])(
    "leaves the key nowhere if the rules name whole keys",
    (steps) => {
      const saved = savedAfter(...steps, deleteUser(gone));

      expect(JSON.stringify(saved)).not.toContain(`"${gone.key}"`);

      expect(lookalikes(saved, gone)).toStrictEqual([]);
    }
  );
});
