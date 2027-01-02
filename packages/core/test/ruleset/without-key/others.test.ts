import { it } from "@fast-check/vitest";
import { evaluate } from "@louver/core/evaluate";
import type { WrittenContext } from "@louver/core/ruleset/context";
import type { Flag } from "@louver/core/ruleset/flag";
import type { Segment } from "@louver/core/ruleset/segment";
import {
  flagWithoutKey,
  segmentWithoutKey,
} from "@louver/core/ruleset/without-key";
import {
  array,
  boolean,
  constant,
  constantFrom,
  record,
  subarray,
} from "fast-check";
import { describe, expect } from "vite-plus/test";

const unwanted = { isMeant: () => true, key: "7", kind: "user" };

const keys = subarray(["7", "77", "ben"], { minLength: 1 });

const sizes = { maxLength: 2, minLength: 1 };
const lists = array(record({ keys, kind: constant("user") }), { maxLength: 1 });
const on = { type: "variant", variant: "on" } as const;

const textOperators = ["contains", "endsWith", "startsWith"] as const;

const configsWith = (
  operators: readonly ("in" | (typeof textOperators)[number])[]
) => {
  const conditions = array(
    record({
      attribute: constantFrom("key", "email"),
      kind: constant("user"),
      negate: boolean(),
      test: record({ operator: constantFrom(...operators), values: keys }),
      type: constant("attribute"),
    }),
    sizes
  );

  return record({
    flagRules: array(conditions, sizes),
    isInSegment: boolean(),
    segment: record({
      excluded: lists,
      included: lists,
      rules: array(record({ conditions }), sizes),
    }),
    targets: lists,
  }).map(({ flagRules, isInSegment, segment, targets }) => ({
    flag: {
      clientSide: false,
      fallthrough: { type: "variant", variant: "off" },
      offVariant: "off",
      on: true,
      rules: [
        ...flagRules.map((all, index) => ({
          conditions: all,
          id: `rule-${index}`,
          serve: on,
        })),
        {
          conditions: [
            { negate: !isInSegment, segment: "testers", type: "segment" },
          ],
          id: "segment",
          serve: on,
        },
      ],
      salt: "salt",
      targets: targets.map((list) => ({ ...list, variant: "on" })),
      variants: [
        { id: "on", value: true },
        { id: "off", value: false },
      ],
    } satisfies Flag,
    segment,
  }));
};

const servedTo = (flag: Flag, segment: Segment, context: WrittenContext) =>
  evaluate(
    { flags: { checkout: flag }, segments: { testers: segment }, version: 1 },
    "checkout",
    context
  );

describe(flagWithoutKey, () => {
  it.prop([configsWith(["in", ...textOperators])])(
    "leaves the key nowhere",
    ({ flag, segment }) => {
      const left = JSON.stringify([
        flagWithoutKey(flag, unwanted),
        segmentWithoutKey(segment, unwanted),
      ]);

      expect(left).not.toContain('"7"');
    }
  );

  it.prop([
    configsWith(["in"]),
    record({
      user: record(
        {
          email: constantFrom("ben", "77", 8, 77, true, [8, "x"], []),
          key: constantFrom("ben", "77"),
        },
        { requiredKeys: ["key"] }
      ),
    }),
  ])(
    "gives the same to everyone else if the rules look for whole values",
    ({ flag, segment }, context) => {
      expect(
        servedTo(
          flagWithoutKey(flag, unwanted),
          segmentWithoutKey(segment, unwanted),
          context
        )
      ).toStrictEqual(servedTo(flag, segment, context));
    }
  );
});
