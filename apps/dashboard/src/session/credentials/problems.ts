import * as Schema from "effect/Schema";

import { signInCodeTexts } from "#dashboard/texts/areas/sign-in-code/sign-in-code-texts.ts";
import type { Translator } from "#dashboard/texts/i18n.ts";

const CodeProblemSchema = Schema.Literals([
  "appIncomplete",
  "appMissing",
  "appWrong",
  "backupMissing",
  "backupWrong",
  "locked",
  "over",
]);

const isCodeProblem = Schema.is(CodeProblemSchema);

/** What can be wrong with the form. */
export const ProblemSchema = Schema.Literals([
  ...CodeProblemSchema.literals,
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
) => {
  if (isCodeProblem(problem)) {
    return signInCodeTexts(i18n).text(problem);
  }

  return problem === "passwordTooShort"
    ? i18n.text("form.passwordTooShort", { count: missing })
    : i18n.text(`form.${problem}`);
};
