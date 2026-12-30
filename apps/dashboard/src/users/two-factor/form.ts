import * as Fn from "effect/Function";
import * as Match from "effect/Match";
import * as Option from "effect/Option";
import * as Redacted from "effect/Redacted";
import * as Schema from "effect/Schema";
import * as Validation from "effect/ui/Validation";

import { fieldProblem } from "#dashboard/components/form/field-problem.ts";
import { isAppCode } from "#dashboard/domain/session/app-code.ts";
import { SecretSchema } from "#dashboard/domain/session/secret.ts";
import { profileTexts } from "#dashboard/texts/areas/profile/profile-texts.ts";
import { signInCodeTexts } from "#dashboard/texts/areas/sign-in-code/sign-in-code-texts.ts";
import type { Translator } from "#dashboard/texts/i18n.ts";

const AskedSchema = Schema.Literals(["code", "password"]);

export type Asked = typeof AskedSchema.Type;

const empty = Redacted.make("");

const validation = Validation.make({
  asked: { value: AskedSchema },
  code: {
    required: ({ asked }) => asked === "code" && "codeMissing",
    rules: [
      [(code, { asked }) => asked !== "code" || isAppCode(code), "incomplete"],
    ],
    value: SecretSchema,
  },
  password: {
    required: ({ asked }) => asked === "password" && "passwordMissing",
    value: SecretSchema,
  },
});

export const ProblemSchema = Schema.Literals([
  "codeMissing",
  "codeWrong",
  "incomplete",
  "passwordMissing",
  "passwordWrong",
  "tooManyAttempts",
]);

const problemOf = fieldProblem(ProblemSchema);

const reject = (problem?: typeof ProblemSchema.Type) => {
  const problems = problem === undefined ? [] : [problem];

  return (form: typeof validation.State.Type) =>
    validation.reject(form, { [form.values.asked]: problems });
};

const start = (asked: Asked) =>
  validation.init({ asked, code: empty, password: empty });

/**
 * The one field of the dialog, a password or a code. `start` empties it, and `refuse` keeps what
 * the server said until the user changes it or sends it again.
 */
export const TwoFactorForm = {
  start,
  change: validation.change,
  problem: (i18n: Translator, form: typeof validation.State.Type) => {
    const texts = profileTexts(i18n);
    const codeTexts = signInCodeTexts(i18n);

    const { code, password } = validation.validate(form).fields;

    return problemOf(form.values.asked === "code" ? code : password).pipe(
      Option.map((problem) =>
        Match.value(problem).pipe(
          Match.when("codeMissing", () => codeTexts.text("appMissing")),
          Match.when("codeWrong", () => codeTexts.text("appWrong")),
          Match.when("incomplete", () => codeTexts.text("appIncomplete")),
          Match.when("passwordMissing", () =>
            texts.text("changePassword.currentMissing")
          ),
          Match.when("passwordWrong", () =>
            texts.text("changePassword.currentWrong")
          ),
          Match.when("tooManyAttempts", () =>
            i18n.text("form.tooManyAttempts")
          ),
          Match.exhaustive
        )
      ),
      Option.getOrUndefined
    );
  },
  refuse: reject,
  State: validation.State,
  submit: Fn.flow(reject(), validation.submit),
  value: (form: typeof validation.State.Type) =>
    validation.validate(form).value,
};
