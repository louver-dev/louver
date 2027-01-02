import { describe, expect, it } from "@effect/vitest";
import { ScalarSchema } from "@louver/contracts/ruleset/context";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

import {
  readTexts,
  readValues,
  writeTexts,
  writeValues,
} from "#dashboard/domain/written-values.ts";

const PlainScalarSchema = ScalarSchema.check(
  Schema.makeFilter((value) => !Object.is(value, -0))
);

describe("values that a person writes", () => {
  it.effect.prop(
    "are the same after writing and reading",
    { values: Schema.Array(PlainScalarSchema) },
    ({ values }) =>
      Effect.sync(() => {
        expect(readValues(writeValues(values))).toStrictEqual(values);
      })
  );

  it.effect.prop(
    "are the same after writing and reading as parts of a text",
    {
      texts: Schema.Array(
        Schema.Union([
          Schema.NonEmptyString,
          Schema.NonEmptyString.check(Schema.isPattern(/^[ ",;\\a]{1,4}$/u)),
        ])
      ),
    },
    ({ texts }) =>
      Effect.sync(() => {
        expect(readTexts(writeTexts(texts))).toStrictEqual(texts);
      })
  );

  it("has no space that a person cannot tell from another one", () => {
    expect(writeTexts(["a\u00A0", "a ", "a  ", "  a", "a\n"])).toBe(
      String.raw`"a\u00a0", "a ", "a \u0020", " \u0020a", "a\n"`
    );

    expect(writeTexts(["a b", "a  b", "a\u00A0b"])).toBe(
      String.raw`a b, "a \u0020b", "a\u00a0b"`
    );
  });

  it.each([
    { text: "DE, AT,, CH ", values: ["DE", "AT", "CH"] },
    { text: "10115\n true", values: [10_115, true] },
    { text: '"10115", "a, b"', values: ["10115", "a, b"] },
    {
      text: "1.10, 007, 1e3, Infinity",
      values: ["1.10", "007", "1e3", "Infinity"],
    },
    { text: 'say "hi", "open', values: ['say "hi"', '"open'] },
    { text: " , ", values: [] },
    { text: "anna berta\r\ncarl\r\n", values: ["anna berta", "carl"] },
    { text: "DE\tAT\tCH", values: ["DE", "AT", "CH"] },
    { text: "a@app.de; b@app.de;", values: ["a@app.de", "b@app.de"] },
    {
      text: "Safari (Mac; Intel), iPad",
      values: ["Safari (Mac; Intel)", "iPad"],
    },
    { text: '"a;b";c', values: ["a;b", "c"] },
    { text: 'a;"b,c";d', values: ["a", "b,c", "d"] },
    { text: '"a";b,c', values: ["a", "b", "c"] },
    { text: 'a, "b, c', values: ["a", '"b, c'] },
  ])("reads $values from $text", ({ text, values }) => {
    expect(readValues(text)).toStrictEqual(values);
  });
});
