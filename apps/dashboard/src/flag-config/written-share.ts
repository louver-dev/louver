import * as Option from "effect/Option";
import * as Result from "effect/Result";
import * as Str from "effect/String";

import { percent, wholeWeight } from "./shares.ts";
import { readNumber } from "./written-values.ts";

const written = /^\d+(?:[.,]\d{0,3})?$/u;

/** What is wrong with a share that a person wrote. */
export type ShareProblem = "notANumber" | "tooExact" | "tooMuch";

/** Reads a percent that a person wrote, with a point or a comma, as a weight. */
export const readShare = (text: string) => {
  const share = Option.filter(readNumber(text), (number) => number >= 0);

  if (Option.isNone(share)) {
    return Result.fail<ShareProblem>("notANumber");
  }

  if (share.value > wholeWeight / percent) {
    return Result.fail<ShareProblem>("tooMuch");
  }

  return written.test(Str.trim(text))
    ? Result.succeed(Math.round(share.value * percent))
    : Result.fail<ShareProblem>("tooExact");
};
