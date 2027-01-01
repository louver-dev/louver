import type { Problem } from "#core/check/check.ts";
import { isJson } from "#core/check/json.ts";
import { isList, isObject } from "#core/check/plain.ts";
import type { FlagDefinition } from "#core/definition/definition.ts";
import type { Json } from "#core/json.ts";
import { mapValues } from "#core/map-values.ts";

import { InvalidChangeError } from "./invalid-change-error.ts";

const collectProblems = () => {
  const problems: Problem[] = [];

  return {
    problems,
    report: (problem: Problem) => {
      problems.push(problem);
    },
  };
};

/** Throws an `InvalidChangeError` with this place if JSON cannot hold the value. */
export const assertJson: (
  value: unknown,
  at: string
) => asserts value is Json = (value, at) => {
  const { problems, report } = collectProblems();

  if (!isJson(value, { at, report })) {
    throw new InvalidChangeError(problems);
  }
};

/** Copies a value with everything in it. Unlike `structuredClone`, it also copies a `Proxy`, such as the state of Vue. */
export const copyJson: (value: Json) => Json = (value) => {
  if (isList(value)) {
    return value.map((item) => copyJson(item));
  }

  return isObject(value) ? mapValues(value, copyJson) : value;
};

/**
 * Copies the default value of a flag now.
 *
 * @param flag - The flag in the code of the app.
 * @returns A function that returns the copy, or throws an `InvalidChangeError` if JSON cannot hold the value. Call it when you need the value.
 */
export const takeDefault = ({
  default: value,
}: Pick<FlagDefinition<unknown>, "default">) => {
  const { problems, report } = collectProblems();

  const copy = isJson(value, { at: "default", report })
    ? copyJson(value)
    : undefined;

  return () => {
    if (copy === undefined) {
      throw new InvalidChangeError(problems);
    }

    return copy;
  };
};
