import { evaluate } from "@louver/core/evaluate";
import type { Flag } from "@louver/core/flag";
import type { Serve } from "@louver/core/serve";
import { describe, expect, it } from "vite-plus/test";

import { rulesetWith } from "../setup/rulesets.ts";

const users = Array.from({ length: 50_000 }, (_, index) => `user-${index}`);

const rollout = (shares: Readonly<Record<string, number>>) =>
  ({
    kind: "user",
    split: Object.entries(shares).map(([variant, weight]) => ({
      variant,
      weight,
    })),
    type: "rollout",
  }) satisfies Serve;

const variantFor = (key: string, flag: Partial<Flag>) => {
  const evaluation = evaluate(rulesetWith(flag), "checkout", { user: { key } });

  return evaluation.type === "served" ? evaluation.variant : evaluation.error;
};

const usersIn = (variant: string, flag: Partial<Flag>) =>
  new Set(users.filter((key) => variantFor(key, flag) === variant));

describe("rollout buckets", () => {
  it.each([
    ["checkout", "user-1", 81_466],
    ["checkout", "user-12", 77_935],
    ["checkout", "user-123", 43_609],
    ["checkout", "user-1234", 20_404],
    ["search-ranking", "user-1", 69_203],
    ["checkout", "Jürgen", 32_806],
    ["checkout", "旗🚩", 26_576],
  ])("puts salt %s and key %s into bucket %i for ever", (salt, key, bucket) => {
    const onlyThisBucket = rollout({
      first: bucket,
      second: 1,
      rest: 99_999 - bucket,
    });

    expect(variantFor(key, { fallthrough: onlyThisBucket, salt })).toBe(
      "second"
    );
  });

  it("uses the salt of the flag in rules, so every rollout of a flag picks the same users", () => {
    const tenth = rollout({ first: 10_000, rest: 90_000 });

    const byRule = usersIn("first", {
      rules: [{ conditions: [], id: "tenth", serve: tenth }],
      salt: "a",
    });

    expect(byRule).toStrictEqual(
      usersIn("first", { fallthrough: tenth, salt: "a" })
    );
  });

  it("rolls out by the key of its own kind", () => {
    const onlyBucketOfUser1 = rollout({
      first: 81_466,
      second: 1,
      rest: 18_533,
    });

    const evaluation = evaluate(
      rulesetWith({
        fallthrough: { ...onlyBucketOfUser1, kind: "organization" },
      }),
      "checkout",
      { organization: { key: "user-1" }, user: { key: "user-2" } }
    );

    expect(evaluation).toMatchObject({
      reason: { rollout: true, type: "fallthrough" },
      variant: "second",
    });
  });

  it("keeps every user of 10 % when the rollout grows to 20 %", () => {
    const before = usersIn("first", {
      fallthrough: rollout({ first: 10_000, rest: 90_000 }),
      salt: "a",
    });

    const after = usersIn("first", {
      fallthrough: rollout({ first: 20_000, rest: 80_000 }),
      salt: "a",
    });

    expect(before.size).toBeGreaterThan(0);
    expect([...before].filter((key) => !after.has(key))).toStrictEqual([]);
    expect(after.size).toBeGreaterThan(before.size);
  });

  it("picks independent users for two salts", () => {
    const tenth = rollout({ first: 10_000, rest: 90_000 });

    const byA = usersIn("first", { fallthrough: tenth, salt: "a" });
    const byB = usersIn("first", { fallthrough: tenth, salt: "b" });
    const both = [...byA].filter((key) => byB.has(key));

    expect(Math.abs(both.length - 500)).toBeLessThan(120);
  });

  it("gives each variant its share of the users", () => {
    const shares = { first: 50_000, rest: 1000, second: 49_000 };

    for (const [variant, weight] of Object.entries(shares)) {
      const expected = (users.length * weight) / 100_000;

      const { size } = usersIn(variant, {
        fallthrough: rollout(shares),
        salt: "a",
      });

      expect(Math.abs(size - expected)).toBeLessThan(5 * Math.sqrt(expected));
    }
  });
});
