import { assert, describe, it } from "@effect/vitest";
import * as Arr from "effect/Array";

import { numberedNames } from "../../src/assistants/numbered-names.ts";

describe(numberedNames, () => {
  it("numbers only the names that more than one item has", () => {
    const items = [
      { name: "Claude Code" },
      { name: "Codex" },
      { name: "Claude Code" },
    ];

    assert.deepStrictEqual(
      Arr.map(numberedNames(items), ({ label }) => label),
      ["Claude Code 1", "Codex", "Claude Code 2"]
    );
  });
});
