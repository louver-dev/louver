import { evaluate } from "@louver/core/evaluate";
import type { Flag } from "@louver/core/ruleset/flag";
import type { Serve } from "@louver/core/ruleset/serve";
import { describe, expect, it } from "vite-plus/test";

import { rulesetWith } from "#test/setup/rulesets.ts";

describe("rollout buckets", () => {
  it.each([
    ["checkout", "user-1", 81_466],
    ["checkout", "user-12", 77_935],
    ["checkout", "user-123", 43_609],
    ["checkout", "user-1234", 20_404],
    ["search-ranking", "user-1", 69_203],
    ["checkout", "Jürgen", 32_806],
    ["checkout", "旗🚩", 26_576],
    ["checkout", "user-1".repeat(200), 57_648],
    ["checkout", "旗".repeat(500), 86_086],
  ])("puts salt %s and key %s into bucket %i for ever", (salt, key, bucket) => {
    const onlyThisBucket = {
      kind: "organization",
      split: [
        { variant: "off", weight: 1 },
        { variant: "first", weight: bucket - 1 },
        { variant: "second", weight: 1 },
        { variant: "rest", weight: 99_999 - bucket },
      ],
      type: "rollout",
    } satisfies Serve;

    const evaluateWith = (flag: Partial<Flag>) =>
      evaluate(rulesetWith({ ...flag, salt }), "checkout", {
        organization: { key },
        user: { key: "somebody" },
      });

    const byFallthrough = evaluateWith({ fallthrough: onlyThisBucket });

    const byRule = evaluateWith({
      rules: [{ conditions: [], id: "rollout", serve: onlyThisBucket }],
    });

    expect(byFallthrough).toMatchObject({
      reason: { rollout: true, type: "fallthrough" },
      variant: "second",
    });

    expect(byRule).toMatchObject({
      reason: { rollout: true, rule: "rollout", type: "rule" },
      variant: "second",
    });
  });
});
