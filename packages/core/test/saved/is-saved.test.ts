import type { Json } from "@louver/core/json";
import type { Condition } from "@louver/core/ruleset/condition";
import type { Rule } from "@louver/core/ruleset/flag";
import type { Serve } from "@louver/core/ruleset/serve";
import type { SavedFlag } from "@louver/core/saved";
import { nothingSaved } from "@louver/core/saved";
import { isSaved } from "@louver/core/saved/is-saved";
import { describe, expect, it } from "vite-plus/test";

import { flagWith, serve } from "#test/setup/rulesets.ts";
import format1 from "#test/setup/saved-format-1.json" with { type: "json" };
import { problemsOf, withFlag } from "#test/setup/saved.ts";

const rollout = (first: number, second: number) =>
  ({
    kind: "user",
    split: [
      { variant: "first", weight: first },
      { variant: "second", weight: second },
    ],
    type: "rollout",
  }) satisfies Serve;

const inPlans = (values: readonly string[]) =>
  ({
    attribute: "plan",
    kind: "user",
    negate: false,
    test: { operator: "in", values },
    type: "attribute",
  }) satisfies Condition;

const rule = {
  conditions: [inPlans(["pro"])],
  id: "pro",
  serve: serve("first"),
} satisfies Rule;

const nested = (levels: number) => {
  let value: Json = 1;

  for (let level = 0; level < levels; level += 1) {
    value = [value];
  }

  return value;
};

const valueWith = (levels: number) =>
  withFlag({
    variants: [...flagWith({}).variants, { id: "deep", value: nested(levels) }],
  });

describe(isSaved, () => {
  it.each([
    { name: "no flags", value: nothingSaved },
    { name: "format 1, as apps have already saved it", value: format1 },
  ])("accepts $name", ({ value }) => {
    expect(problemsOf(value)).toStrictEqual([]);
  });

  it("only asks for an update when a newer release saved the flags", () => {
    const newer = { ...format1, format: 2, flags: [], webhooks: {} };

    expect(problemsOf(newer)).toStrictEqual([
      "format is 2, so a newer release of Louver saved these flags. This one reads up to 1. Update Louver in this app",
    ]);
  });

  it("names every place that is wrong", () => {
    const value = {
      ...withFlag({ name: "", tags: ["a", "a "] }),
      version: -1,
    };

    expect(problemsOf(value)).toStrictEqual([
      "flags.checkout.name is not a text of at least 1 character",
      "flags.checkout.tags[1] is not a text without spaces at the start or the end",
      "version is not a whole number of 0 or more",
    ]);
  });

  it("names what does not fit together", () => {
    const value = withFlag({
      fallthrough: {
        kind: "user",
        split: [{ variant: "gone", weight: 1 }],
        type: "rollout",
      },
      rules: [
        {
          conditions: [
            { negate: false, segment: "testers", type: "segment" },
            { negate: false, segment: "constructor", type: "segment" },
          ],
          id: "where-1",
          serve: serve("first"),
        },
      ],
    });

    expect(problemsOf(value)).toStrictEqual([
      "flags.checkout.fallthrough.split has weights that add up to 1, not 100000",
      'flags.checkout.fallthrough.split[0].variant variant "gone" does not exist',
      'flags.checkout.rules[0].conditions[0].segment segment "testers" does not exist',
      'flags.checkout.rules[0].conditions[1].segment segment "constructor" does not exist',
    ]);
  });

  it.each<{
    readonly part: Partial<SavedFlag>;
    readonly problem: string;
  }>([
    {
      part: { variants: [...flagWith({}).variants, { id: "off", value: 1 }] },
      problem: 'variants[4].id variant "off" already exists',
    },
    {
      part: { rules: [rule, rule] },
      problem: "rules[1].id is the id of an earlier rule too",
    },
    { part: { tags: ["shop", "shop"] }, problem: "tags[1] is there twice" },
    {
      part: { targets: [{ keys: ["u1"], kind: "user", variant: "gone" }] },
      problem: 'targets[0].variant variant "gone" does not exist',
    },
    {
      part: { offVariant: "gone" },
      problem: 'offVariant variant "gone" does not exist',
    },
    {
      part: { rules: [{ ...rule, serve: serve("gone") }] },
      problem: 'rules[0].serve.variant variant "gone" does not exist',
    },
    {
      part: { fallthrough: rollout(60_000, 60_000) },
      problem:
        "fallthrough.split has weights that add up to 120000, not 100000",
    },
    {
      part: {
        fallthrough: {
          kind: "user",
          split: [
            { variant: "first", weight: 50_000 },
            { variant: "first", weight: 50_000 },
          ],
          type: "rollout",
        },
      },
      problem:
        'fallthrough.split[1].variant variant "first" is already in this rollout',
    },
    {
      part: { fallthrough: rollout(0.5, 99_999.5) },
      problem: "fallthrough.split[0].weight is not a whole number of 0 or more",
    },
    {
      part: { rules: [{ ...rule, conditions: [inPlans([])] }] },
      problem: "rules[0].conditions[0].test.values is empty",
    },
    {
      part: { variants: [] },
      problem: "variants is empty",
    },
  ])("refuses a flag because $problem", ({ part, problem }) => {
    expect(problemsOf(withFlag(part))).toContain(`flags.checkout.${problem}`);
  });

  it("refuses a form that only JavaScript knows", () => {
    const { checkout } = withFlag({}).flags;

    const flags = {
      checkout: { ...checkout, fallthrough: { type: "constructor" } },
    };

    expect(problemsOf({ ...nothingSaved, flags })).toStrictEqual([
      "flags.checkout.fallthrough.type is not one of rollout, variant",
    ]);
  });

  it.each(["a", "0.a_b-C", "a".repeat(128)])("accepts the key %s", (key) => {
    const { checkout } = withFlag({}).flags;

    expect(
      problemsOf({ ...nothingSaved, flags: { [key]: checkout } })
    ).toStrictEqual([]);
  });

  it.each(["a".repeat(129), "", "-a", ".a", "a b", "ä"])(
    "refuses the key %s",
    (key) => {
      const { checkout } = withFlag({}).flags;

      expect(
        problemsOf({ ...nothingSaved, flags: { [key]: checkout } })
      ).toHaveLength(1);
    }
  );

  it("accepts 32 levels in a value, and no more", () => {
    expect(problemsOf(valueWith(32))).toStrictEqual([]);

    expect(problemsOf(valueWith(33))).toStrictEqual([
      "flags.checkout.variants[4].value has more than 32 levels of objects and lists",
    ]);
  });

  it("never repeats the key of a user", () => {
    const key = "maria@example.com";

    const value = withFlag({
      targets: [
        { keys: [key, key, `${key}\0`], kind: "user", variant: "first" },
        { keys: [key], kind: "user", variant: "second" },
      ],
      variants: [
        ...flagWith({}).variants,
        { id: "byUser", value: { [`${key}\0`]: true } },
      ],
    });

    const repeated = withFlag({
      targets: [{ keys: [key, key], kind: "user", variant: "first" }],
    });

    expect(problemsOf(value)).toStrictEqual([
      "flags.checkout.targets[0].keys[2] has a NUL character or broken Unicode",
      "flags.checkout.variants[4].value has a NUL character or broken Unicode",
    ]);

    expect(problemsOf(repeated)).toStrictEqual([
      "flags.checkout.targets[0].keys[1] already has an exception",
    ]);
  });
});
