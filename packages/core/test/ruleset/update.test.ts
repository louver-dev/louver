import { applyUpdate, updateBetween } from "@louver/core/ruleset/update";
import { describe, expect, it } from "vite-plus/test";

import { flagWith } from "#test/setup/rulesets.ts";

const flag = flagWith({});
const segment = { excluded: [], included: [], rules: [] };

const rulesetOf = (
  version: number,
  keys: readonly string[],
  segmentKeys: readonly string[] = []
) => ({
  flags: Object.fromEntries(keys.map((key) => [key, flag])),
  segments: Object.fromEntries(segmentKeys.map((key) => [key, segment])),
  version,
});

describe(updateBetween, () => {
  it.each([
    { after: ["a"], before: ["a", "b", "c"], name: "most flags are gone" },
    { after: ["c", "d"], before: ["a", "b"], name: "all flags are other ones" },
  ])("is the new ruleset when $name", ({ after, before }) => {
    const next = rulesetOf(2, after);

    expect(updateBetween(rulesetOf(1, before), next)).toBe(next);
  });

  it("is the new ruleset when most segments are gone", () => {
    const next = rulesetOf(2, ["a"]);

    expect(updateBetween(rulesetOf(1, ["a"], ["x", "y"]), next)).toBe(next);
  });

  it("only names what is gone when more stays", () => {
    const before = rulesetOf(1, ["a", "b", "c"]);
    const after = rulesetOf(2, ["a", "b"]);

    expect(updateBetween(before, after)).toStrictEqual({
      ...rulesetOf(2, []),
      removed: { flags: ["c"], segments: [] },
    });
  });
});

describe(applyUpdate, () => {
  it("adds and removes flags that have the key of an inherited property", () => {
    const keys = ["__proto__", "constructor"];
    const without = rulesetOf(1, ["a", "b"]);
    const added = rulesetOf(2, ["a", "b", ...keys]);

    const afterAdding = applyUpdate(without, updateBetween(without, added));
    const afterRemoving = applyUpdate(added, updateBetween(added, without));

    expect(Object.keys(afterAdding.flags)).toStrictEqual(["a", "b", ...keys]);
    expect(Object.keys(afterRemoving.flags)).toStrictEqual(["a", "b"]);
  });
});
