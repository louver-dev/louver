import { describe, expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Result from "effect/Result";
import * as Schema from "effect/Schema";

import { readNumber, writeNumber } from "../../src/domain/written-number.ts";

describe("numbers that a person writes", () => {
  it.effect.prop(
    "are the same after writing and reading",
    { number: Schema.Finite },
    ({ number }) =>
      Effect.sync(() => {
        expect(readNumber(writeNumber(number))).toStrictEqual(
          Result.succeed(number + 0)
        );
      })
  );

  it("are the same with exactly three decimals", () => {
    expect(readNumber(writeNumber(1.234))).toStrictEqual(Result.succeed(1.234));
  });

  it.each([
    { number: Result.succeed(1.5), text: " 1,5 " },
    { number: Result.succeed(-3), text: "-3" },
    { number: Result.succeed(0.125), text: "0,125" },
    { number: Result.succeed(1234.567), text: "1234.567" },
    { number: Result.fail("grouped"), text: "1,000" },
    { number: Result.fail("grouped"), text: "-1.000" },
    { number: Result.fail("grouped"), text: "1.234.567,5" },
    { number: Result.fail("grouped"), text: "12 500" },
    { number: Result.fail("grouped"), text: "1'000" },
    { number: Result.fail("notANumber"), text: "ten" },
    { number: Result.fail("notANumber"), text: "" },
  ])("reads $text", ({ number, text }) => {
    expect(readNumber(text)).toStrictEqual(number);
  });
});
