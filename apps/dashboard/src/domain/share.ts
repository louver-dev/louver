import * as Num from "effect/Number";
import * as Option from "effect/Option";
import * as Result from "effect/Result";
import * as Str from "effect/String";

/** The weights of a distribution add up to this, so a percent has three decimals. */
export const wholeWeight = 100_000;

/** The weight of one percent. */
export const percent = 1000;

const written = /^\d+(?:[.,]\d{0,3})?$/u;

/** What is wrong with a share that a person wrote. */
export type ShareProblem = "notANumber" | "tooExact" | "tooMuch";

/** Reads a percent that a person wrote, with a point or a comma, as a weight. */
export const readShare = (text: string) => {
  const trimmed = Str.trim(text);

  const share = Num.parse(Str.replace(",", ".")(trimmed)).pipe(
    Option.filter((number) => number >= 0)
  );

  if (Option.isNone(share)) {
    return Result.fail<ShareProblem>("notANumber");
  }

  if (share.value > wholeWeight / percent) {
    return Result.fail<ShareProblem>("tooMuch");
  }

  return written.test(trimmed)
    ? Result.succeed(Math.round(share.value * percent))
    : Result.fail<ShareProblem>("tooExact");
};
