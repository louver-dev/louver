import { describe, expect, it } from "@effect/vitest";
import * as Arr from "effect/Array";

import {
  attributeKey,
  attributeRow,
} from "#dashboard/projects/attributes/attribute-row.ts";
import { english } from "#test/setup/translators.ts";

const seats = { attribute: "seats", kind: "team" };

describe(attributeRow, () => {
  it("says what an attribute can be, and names only the first values", () => {
    const { cells } = attributeRow(english, {
      ...seats,
      sources: ["app", "person"],
      types: ["boolean", "text"],
      values: Arr.makeBy(8, String),
    });

    expect(cells).toStrictEqual([
      "Yes or no, Any text, 0, 1, 2, 3, 4, 3 more",
      "Apps and people",
    ]);
  });
});

describe("the values of an attribute", () => {
  it("have quotes where one looks like two, or like nothing", () => {
    const { cells } = attributeRow(english, {
      ...seats,
      sources: ["person"],
      types: [],
      values: ["a, b", "a", "b", " "],
    });

    expect(cells[0]).toBe('"a, b", a, b, " "');
  });
});

describe(attributeKey, () => {
  it("has another key for the same name with a dot in it", () => {
    expect(attributeKey(seats)).not.toBe(
      attributeKey({ attribute: "team.seats", kind: "user" })
    );
  });
});
