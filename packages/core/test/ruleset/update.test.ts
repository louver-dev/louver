import { applyUpdate, updateBetween } from "@louver/core/ruleset/update";
import { describe, expect, it } from "vite-plus/test";

import { flagWith } from "../setup/rulesets.ts";

const rulesetOf = (version: number, keys: readonly string[]) => ({
  flags: Object.fromEntries(keys.map((key) => [key, flagWith({})])),
  segments: {},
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
