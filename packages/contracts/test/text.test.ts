import { assert, describe, it } from "@effect/vitest";
import { DescriptionSchema, NameSchema } from "@louver/contracts/text";
import * as Arr from "effect/Array";
import * as Schema from "effect/Schema";

describe("text", () => {
  it("names and descriptions hold only text that every database keeps", () => {
    const texts = ["a\0b", "a\uD83D", "Prüfung 🚩"];

    assert.deepStrictEqual(
      Arr.map([NameSchema, DescriptionSchema], (schema) =>
        Arr.map(texts, (text) => Schema.is(schema)(text))
      ),
      [
        [false, false, true],
        [false, false, true],
      ]
    );
  });
});
