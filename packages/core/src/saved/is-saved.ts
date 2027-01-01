import type { Problem } from "#core/check/check.ts";
import { isObject } from "#core/check/plain.ts";
import { isNumber, isText } from "#core/scalar.ts";

import { findBrokenRules } from "./broken-rules.ts";
import { hasSavedFields } from "./fields.ts";
import type { SavedFlags } from "./flags.ts";

const newestFormat = 1;

/** Tells if a value is what an app saved, and reports everything that is wrong with it. */
export const isSaved = (
  value: unknown,
  report: (problem: Problem) => void
): value is SavedFlags => {
  if (isText(value)) {
    report({ at: "", problem: "is a text. Use `JSON.parse` in `load`" });

    return false;
  }

  const format =
    isObject(value) && "format" in value ? value.format : undefined;

  if (isNumber(format) && format > newestFormat) {
    report({
      at: "format",
      problem: `is ${format}, so a newer release of Louver saved these flags. This one reads up to ${newestFormat}. Update Louver in this app`,
    });

    return false;
  }

  if (!hasSavedFields(value, { at: "", report })) {
    return false;
  }

  const broken = findBrokenRules(value);

  for (const problem of broken) {
    report(problem);
  }

  return broken.length === 0;
};
