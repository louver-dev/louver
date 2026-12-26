import * as Schema from "effect/Schema";

import type { Translator } from "../../texts/i18n.ts";

/** What can be wrong with the form. */
export const ProblemSchema = Schema.Literals([
  "codeMissing",
  "codeWrong",
  "credentialsWrong",
  "emailInvalid",
  "emailMissing",
  "nameMissing",
  "nameTooLong",
  "passwordMissing",
  "passwordTooShort",
  "tooManyAttempts",
  "unavailable",
]);

export type Problem = typeof ProblemSchema.Type;

/** A problem in words. `missing` is the number of characters that the password still needs. */
export const problemText = (
  i18n: Translator,
  problem: Problem,
  missing: number
) =>
  problem === "passwordTooShort"
    ? i18n.text("form.passwordTooShort", { count: missing })
    : i18n.text(`form.${problem}`);
