import { assert, describe, it } from "@effect/vitest";
import { DescriptionSchema, NameSchema } from "@louver/contracts/text";
import * as Schema from "effect/Schema";

describe("text", () => {
  it("names and descriptions hold only text that every database keeps", () => {
    const texts = ["a\0b", "a\uD83D", "Prüfung 🚩"];

    assert.deepStrictEqual(
      [NameSchema, DescriptionSchema].map((schema) =>
        texts.map((text) => Schema.is(schema)(text))
      ),
      [
        [false, false, true],
        [false, false, true],
      ]
    );
  });
});
