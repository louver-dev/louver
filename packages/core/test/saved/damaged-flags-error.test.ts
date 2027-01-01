import { nothingSaved } from "@louver/core/saved";
import { readSaved } from "@louver/core/saved/damaged-flags-error";
import { describe, expect, it } from "vite-plus/test";

describe(readSaved, () => {
  it.each([
    { problem: "The whole object is not a plain object", saved: [] },
    {
      problem: "The whole object is a text. Use `JSON.parse` in `load`",
      saved: '{ "format": 1 }',
    },
    {
      problem:
        "The whole object has a property that is not one of format, flags, sdkKeys, segments, version",
      saved: { ...nothingSaved, _id: 1 },
    },
  ])("says $problem", ({ problem, saved }) => {
    expect(() => readSaved(JSON.stringify(saved))).toThrow(
      `Louver cannot read the saved flags:\n  ${problem}`
    );
  });

  it("shows only the first five problems", () => {
    const flags = Object.fromEntries(
      ["a", "b", "c", "d", "e", "f", "g"].map((key) => [key, true])
    );

    expect(() => readSaved(JSON.stringify({ ...nothingSaved, flags }))).toThrow(
      /flags\.e is not a plain object\n {2}and 2 more$/u
    );
  });
});
