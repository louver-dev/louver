import { evaluate } from "@louver/core/evaluate";
import type { Condition } from "@louver/core/ruleset/condition";
import type { ContextEntry } from "@louver/core/ruleset/context";
import type { Ruleset } from "@louver/core/ruleset/ruleset";
import type { Segment } from "@louver/core/ruleset/segment";
import { describe, expect, it } from "vite-plus/test";

import { rulesetWith, serve } from "#test/setup/rulesets.ts";

const matches = (
  condition: Condition,
  entry: ContextEntry,
  segments?: Ruleset["segments"]
) => {
  const ruleset = rulesetWith(
    { rules: [{ conditions: [condition], id: "only", serve: serve("first") }] },
    segments
  );

  const evaluation = evaluate(ruleset, "checkout", { user: entry });

  return evaluation.type === "served" && evaluation.variant === "first";
};

const matchBothWays = (
  condition: Omit<Extract<Condition, { type: "attribute" }>, "negate">,
  entry: ContextEntry
) => [
  matches({ ...condition, negate: false }, entry),
  matches({ ...condition, negate: true }, entry),
];

describe(evaluate, () => {
  it.each([
    [{ operator: "in", values: ["pro", 1] }, "pro", true],
    [{ operator: "in", values: ["pro", 1] }, "free", false],
    [{ operator: "in", values: ["Pro"] }, "pro", false],
    [{ operator: "in", values: ["1"] }, 1, false],
    [{ operator: "in", values: [1] }, "1", false],
    [{ operator: "in", values: ["true"] }, true, false],
    [{ operator: "in", values: ["beta"] }, ["staff", "beta"], true],
    [{ operator: "in", values: ["beta"] }, [], false],
    [
      { operator: "contains", values: ["b@", "example"] },
      "a@example.com",
      true,
    ],
    [{ operator: "contains", values: ["EXAMPLE"] }, "a@example.com", false],
    [
      { operator: "contains", values: ["a@example.com.au"] },
      "a@example.com",
      false,
    ],
    [{ operator: "startsWith", values: ["a@"] }, "a@example.com", true],
    [{ operator: "startsWith", values: [".com"] }, "a@example.com", false],
    [{ operator: "endsWith", values: [".com"] }, "a@example.com", true],
    [{ operator: "endsWith", values: ["a@"] }, "a@example.com", false],
    [{ operator: "contains", values: ["1"] }, [1, "21"], true],
    [{ operator: "greaterThan", value: 18 }, 19, true],
    [{ operator: "greaterThan", value: 18 }, 18, false],
    [{ operator: "greaterThan", value: 18 }, 17, false],
    [{ operator: "greaterThanOrEqual", value: 18 }, 18, true],
    [{ operator: "greaterThanOrEqual", value: 18 }, 19, true],
    [{ operator: "greaterThanOrEqual", value: 18 }, 17, false],
    [{ operator: "lessThan", value: 18 }, 17, true],
    [{ operator: "lessThan", value: 18 }, 18, false],
    [{ operator: "lessThan", value: 18 }, 19, false],
    [{ operator: "lessThanOrEqual", value: 18 }, 18, true],
    [{ operator: "lessThanOrEqual", value: 18 }, 17, true],
    [{ operator: "lessThanOrEqual", value: 18 }, 19, false],
  ] as const)(
    "tests %j against %j as %s, and negate flips it",
    (test, value, expected) => {
      const condition = {
        test,
        attribute: "attribute",
        kind: "user",
        type: "attribute",
      } as const;

      const entry = { attribute: value, key: "u1" };

      expect(matchBothWays(condition, entry)).toStrictEqual([
        expected,
        !expected,
      ]);
    }
  );

  it.each([
    ["user", "constructor", { operator: "in", values: [1] }],
    ["toString", "name", { operator: "in", values: ["toString"] }],
    ["user", "age", { operator: "greaterThan", value: 18 }],
    ["user", "count", { operator: "contains", values: ["3"] }],
  ] as const)(
    "has nothing to test in %s.%s with %j, so negate does not match either",
    (kind, attribute, test) => {
      const condition = { attribute, kind, test, type: "attribute" } as const;
      const entry = { age: "30", count: 3, key: "u1" };

      expect(matchBothWays(condition, entry)).toStrictEqual([false, false]);
    }
  );

  it.each([
    ["plan", true],
    ["groups", true],
    ["constructor", false],
  ])("tests that the attribute %s exists as %s", (attribute, expected) => {
    const condition = {
      attribute,
      kind: "user",
      test: { operator: "exists" },
      type: "attribute",
    } as const;

    const entry = { groups: [], key: "u1", plan: false };

    expect(matchBothWays(condition, entry)).toStrictEqual([
      expected,
      !expected,
    ]);
  });

  it("reads a kind or an attribute that is undefined as missing", () => {
    const condition = {
      attribute: "plan",
      kind: "user",
      test: { operator: "in", values: ["pro"] },
      type: "attribute",
    } as const;

    const ruleset = rulesetWith({
      rules: [
        {
          conditions: [{ ...condition, negate: true }],
          id: "only",
          serve: serve("first"),
        },
      ],
    });

    const withoutUser = Object.fromEntries([["user", undefined]]);

    const withoutPlan = {
      ...Object.fromEntries([["plan", undefined]]),
      key: "u1",
    };

    expect(evaluate(ruleset, "checkout", withoutUser)).toStrictEqual(
      evaluate(ruleset, "checkout", {})
    );

    expect(matchBothWays(condition, withoutPlan)).toStrictEqual([false, false]);

    expect(
      matchBothWays({ ...condition, test: { operator: "exists" } }, withoutPlan)
    ).toStrictEqual([false, true]);
  });

  it.each([
    ["excluded", false],
    ["included", true],
    ["pro", true],
    ["half pro", false],
    ["other", false],
  ])("decides the segment membership of the user %s as %s", (key, member) => {
    const staff: Segment = {
      excluded: [
        { keys: ["included"], kind: "organization" },
        { keys: ["excluded"], kind: "user" },
      ],
      included: [
        { keys: ["other"], kind: "organization" },
        { keys: ["excluded", "included"], kind: "user" },
      ],
      rules: [
        {
          conditions: [
            {
              attribute: "missing",
              kind: "user",
              negate: false,
              test: { operator: "in", values: ["pro"] },
              type: "attribute",
            },
          ],
        },
        {
          conditions: [
            {
              attribute: "key",
              kind: "user",
              negate: false,
              test: { operator: "in", values: ["excluded", "half pro", "pro"] },
              type: "attribute",
            },
            {
              attribute: "key",
              kind: "user",
              negate: true,
              test: { operator: "startsWith", values: ["half"] },
              type: "attribute",
            },
          ],
        },
      ],
    };

    const condition = { segment: "staff", type: "segment" } as const;

    expect([
      matches({ ...condition, negate: false }, { key }, { staff }),
      matches({ ...condition, negate: true }, { key }, { staff }),
    ]).toStrictEqual([member, !member]);
  });

  it("never matches a segment that does not exist, also when negated", () => {
    const condition = { segment: "constructor", type: "segment" } as const;

    expect([
      matches({ ...condition, negate: false }, { key: "u1" }),
      matches({ ...condition, negate: true }, { key: "u1" }),
    ]).toStrictEqual([false, false]);
  });
});
