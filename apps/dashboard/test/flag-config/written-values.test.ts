import { describe, expect, it } from "@effect/vitest";
import { ScalarSchema } from "@louver/contracts/ruleset/context";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

import {
  readNumber,
  readTexts,
  readValues,
  writeTexts,
  writeValues,
} from "../../src/flag-config/written-values.ts";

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
    { texts: Schema.Array(Schema.NonEmptyString) },
    ({ texts }) =>
      Effect.sync(() => {
        expect(readTexts(writeTexts(texts))).toStrictEqual(texts);
      })
  );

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
  ])("reads $values from $text", ({ text, values }) => {
    expect(readValues(text)).toStrictEqual(values);
  });

  it.each([
    { number: Option.some(1.5), text: " 1,5 " },
    { number: Option.some(-3), text: "-3" },
    { number: Option.none(), text: "ten" },
    { number: Option.none(), text: "" },
  ])("reads $number from $text", ({ number, text }) => {
    expect(readNumber(text)).toStrictEqual(number);
  });
});
