import { assert, describe, it } from "@effect/vitest";
import * as Arr from "effect/Array";

import {
  distinctNames,
  numberedNames,
} from "../../src/assistants/distinct-names.ts";

const labels = (named: readonly { readonly label: string }[]) =>
  Arr.map(named, ({ label }) => label);

describe(numberedNames, () => {
  it("numbers only the names that more than one item has", () => {
    const items = [
      { name: "Claude Code" },
      { name: "Codex" },
      { name: "Claude Code" },
    ];

    assert.deepStrictEqual(labels(numberedNames(items)), [
      "Claude Code 1",
      "Codex",
      "Claude Code 2",
    ]);
  });
});

describe(distinctNames, () => {
  it("adds the detail only to the names that more than one item has", () => {
    const items = [
      { key: "kiosk", name: "Kiosk" },
      { key: "bakery", name: "Bakery" },
      { key: "kiosk-2", name: "Kiosk" },
    ];

    assert.deepStrictEqual(
      labels(distinctNames(items, ({ key }) => `(${key})`)),
      ["Kiosk (kiosk)", "Bakery", "Kiosk (kiosk-2)"]
    );
  });
});
