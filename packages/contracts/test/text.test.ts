import { assert, describe, it } from "@effect/vitest";
import {
  NewDescriptionSchema,
  NewNameSchema,
} from "@louver/contracts/new-text";
import { DescriptionSchema, NameSchema } from "@louver/contracts/text";
import * as Arr from "effect/Array";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";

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

  it.each([
    { max: 100, stored: NameSchema, written: NewNameSchema },
    { max: 2000, stored: DescriptionSchema, written: NewDescriptionSchema },
  ])(
    "a new text has at most $max characters, a stored one stays as it is",
    ({ max, stored, written }) => {
      const longest = Str.repeat("a", max);

      assert.isTrue(Schema.is(written)(longest));

      assert.isFalse(Schema.is(written)(`${longest}a`));

      assert.isTrue(Schema.is(stored)(`${longest}a`));
    }
  );
});
