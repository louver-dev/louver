import type { Problem } from "#core/check/check.ts";
import { isJson } from "#core/check/json.ts";
import type { Json } from "#core/ruleset/flag.ts";

import { InvalidChangeError } from "./invalid-change-error.ts";

/** Throws an `InvalidChangeError` with this place if JSON cannot hold the value. */
export const assertJson: (
  value: unknown,
  at: string
) => asserts value is Json = (value, at) => {
  const problems: Problem[] = [];

  const report = (problem: Problem) => {
    problems.push(problem);
  };

  if (!isJson(value, { at, report })) {
    throw new InvalidChangeError(problems);
  }
};
