import type { Condition } from "@louver/core/condition";
import type { ContextEntry } from "@louver/core/context";
import { evaluate } from "@louver/core/evaluate";
import type { Ruleset } from "@louver/core/ruleset";
import type { Segment } from "@louver/core/segment";
import { describe, expect, it } from "vite-plus/test";

import { rulesetWithCondition } from "../setup/rulesets.ts";

const user = { key: "u1" };

const matches = (
  condition: Condition,
  entry: ContextEntry,
  segments?: Ruleset["segments"]
) => {
  const ruleset = rulesetWithCondition(condition, segments);
  const evaluation = evaluate(ruleset, "checkout", { user: entry });

  return evaluation.type === "served" && evaluation.variant === "first";
};

describe(evaluate, () => {
  it.each([
    [{ operator: "in", values: ["pro", 1] }, "pro", true],
    [{ operator: "in", values: ["pro", 1] }, "free", false],
    [{ operator: "in", values: ["Pro"] }, "pro", false],
    [{ operator: "in", values: ["1"] }, 1, false],
    [{ operator: "in", values: [1] }, "1", false],
    [{ operator: "in", values: ["true"] }, true, false],
    [{ operator: "in", values: ["beta"] }, ["staff", "beta"], true],
    [{ operator: "in", values: ["beta"] }, ["staff", "free"], false],
    [{ operator: "in", values: ["beta"] }, [], false],
    [{ operator: "greaterThan", value: 18 }, [], false],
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
    [{ operator: "greaterThanOrEqual", value: 18 }, 18, true],
    [{ operator: "greaterThanOrEqual", value: 18 }, 19, true],
    [{ operator: "greaterThanOrEqual", value: 18 }, 17, false],
    [{ operator: "lessThan", value: 18 }, 17, true],
    [{ operator: "lessThan", value: 18 }, 18, false],
    [{ operator: "lessThanOrEqual", value: 18 }, 18, true],
    [{ operator: "lessThanOrEqual", value: 18 }, 17, true],
    [{ operator: "contains", value: 18, values: ["pro"] }, "pro", true],
    [{ operator: "lessThanOrEqual", value: 18 }, 19, false],
    [{ operator: "greaterThan", value: 18 }, ["30", 3], false],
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

      expect([
        matches({ ...condition, negate: false }, entry),
        matches({ ...condition, negate: true }, entry),
      ]).toStrictEqual([expected, !expected]);
    }
  );

  it.each([
    ["user", "missing", { operator: "in", values: [1] }],
    ["organization", "key", { operator: "in", values: ["u1"] }],
    ["user", "constructor", { operator: "in", values: [1] }],
    ["user", "__proto__", { operator: "in", values: [1] }],
    ["toString", "name", { operator: "in", values: ["toString"] }],
    ["user", "age", { operator: "greaterThan", value: 18 }],
    ["user", "count", { operator: "contains", values: ["3"] }],
  ] as const)(
    "has nothing to test in %s.%s with %j, so negate does not match either",
    (kind, attribute, test) => {
      const condition = { attribute, kind, test, type: "attribute" } as const;
      const entry = { age: "30", count: 3, key: "u1" };

      expect([
        matches({ ...condition, negate: false }, entry),
        matches({ ...condition, negate: true }, entry),
      ]).toStrictEqual([false, false]);
    }
  );

  it.each([
    ["user", "plan", true],
    ["user", "groups", true],
    ["user", "missing", false],
    ["user", "constructor", false],
    ["user", "__proto__", false],
    ["organization", "key", false],
  ])("tests that %s.%s exists as %s", (kind, attribute, expected) => {
    const condition = {
      attribute,
      kind,
      test: { operator: "exists" },
      type: "attribute",
    } as const;

    const entry = { groups: [], key: "u1", plan: false };

    expect([
      matches({ ...condition, negate: false }, entry),
      matches({ ...condition, negate: true }, entry),
    ]).toStrictEqual([expected, !expected]);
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
              attribute: "key",
              kind: "user",
              negate: false,
              test: { operator: "in", values: ["never"] },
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

  it("counts a context without the attributes of a segment as not in it", () => {
    const pro: Segment = {
      excluded: [],
      included: [],
      rules: [
        {
          conditions: [
            {
              attribute: "plan",
              kind: "user",
              negate: false,
              test: { operator: "in", values: ["pro"] },
              type: "attribute",
            },
          ],
        },
      ],
    };

    const notPro = { negate: true, segment: "pro", type: "segment" } as const;

    expect(matches(notPro, user, { pro })).toBe(true);
  });

  it.each(["missing", "constructor", "__proto__"])(
    "never matches the segment %s that does not exist, also when negated",
    (segment) => {
      const condition = { segment, type: "segment" } as const;

      expect([
        matches({ ...condition, negate: false }, user),
        matches({ ...condition, negate: true }, user),
      ]).toStrictEqual([false, false]);
    }
  );
});
