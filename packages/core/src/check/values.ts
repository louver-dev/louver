import { isBoolean, isNumber, isText } from "#core/scalar.ts";

import type { Check, Place } from "./check.ts";
import { refuse } from "./check.ts";

const fits = (value: string, place: Place) =>
  !(value.includes("\0") || /\p{Surrogate}/u.test(value)) ||
  refuse(place, "has a NUL character or broken Unicode");

export const isTrueOrFalse: Check<boolean> = (value, place): value is boolean =>
  isBoolean(value) || refuse(place, "is not true or false");

export const isFiniteNumber: Check<number> = (value, place): value is number =>
  (isNumber(value) && Number.isFinite(value)) ||
  refuse(place, "is not a finite number");

export const isNatural: Check<number> = (value, place): value is number =>
  (isNumber(value) && Number.isSafeInteger(value) && value >= 0) ||
  refuse(place, "is not a whole number of 0 or more");

export const text: (
  expected: string,
  isExpected: (value: string) => boolean
) => Check<string> =
  (expected, isExpected) =>
  (value, place): value is string =>
    isText(value) && isExpected(value)
      ? fits(value, place)
      : refuse(place, `is not ${expected}`);

export const oneOf: <const Value extends string>(
  ...allowed: readonly Value[]
) => Check<Value> =
  <const Value extends string>(...allowed: readonly Value[]) =>
  (value, place): value is Value =>
    allowed.some((known) => known === value) ||
    refuse(place, `is not ${allowed.join(" or ")}`);

export const isScalar: Check<boolean | number | string> = (
  value,
  place
): value is boolean | number | string => {
  if (isText(value)) {
    return fits(value, place);
  }

  return (
    isBoolean(value) ||
    (isNumber(value) && Number.isFinite(value)) ||
    refuse(place, "is not a text, a finite number, true or false")
  );
};
