import * as Num from "effect/Number";
import * as Option from "effect/Option";
import * as Result from "effect/Result";
import * as Str from "effect/String";

const grouped = /^[+-]?(?!0[.,])\d{1,3}(?:[.,\s'’]\d{3})+(?:[.,]\d+)?$/u;

/** What is wrong with a number that a person wrote. One with a separator for thousands is `grouped`, because `1,000` could also mean 1. */
export type NumberProblem = "grouped" | "notANumber";

const parse = (text: string) =>
  Num.parse(Str.replace(",", ".")(text)).pipe(
    Option.filter((number) => Number.isFinite(number)),
    Result.fromOption(() => "notANumber" as const)
  );

/** Reads one number. A comma can separate the decimals, too. */
export const readNumber = (text: string) => {
  const trimmed = Str.trim(text);

  return grouped.test(trimmed)
    ? Result.fail<NumberProblem>("grouped")
    : parse(trimmed);
};

/** Writes a number so that `readNumber` finds the same one again. */
export const writeNumber = (number: number) =>
  grouped.test(`${number}`) ? `${number}0` : `${number}`;
