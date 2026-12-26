import { passwordLength } from "@louver/contracts/user/credentials";
import * as Fn from "effect/Function";
import * as Match from "effect/Match";
import * as Option from "effect/Option";
import * as Redacted from "effect/Redacted";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";
import * as Validation from "effect/ui/Validation";

import { fieldProblem } from "../../components/form/field-problem.ts";
import { SecretSchema } from "../../domain/session/secret.ts";
import { profileTexts } from "../../texts/areas/profile/profile-texts.ts";
import type { Translator } from "../../texts/i18n.ts";

const missingCharacters = (password: Redacted.Redacted) =>
  passwordLength.minimum - password.pipe(Redacted.value, Str.length);

const validation = Validation.make({
  current: { required: "currentMissing", value: SecretSchema },
  next: {
    required: "nextMissing",
    rules: [
      [
        (password: Redacted.Redacted) => missingCharacters(password) <= 0,
        "nextTooShort",
      ],
    ],
    value: SecretSchema,
  },
});

export const PasswordFieldSchema = Schema.Literals(["current", "next"]);

export type PasswordField = typeof PasswordFieldSchema.Type;

export type PasswordFormState = typeof validation.State.Type;

const RefusalSchema = Schema.Literals(["currentWrong", "tooManyAttempts"]);

const problemOf = fieldProblem(
  Schema.Literals([
    "currentMissing",
    "currentWrong",
    "nextMissing",
    "nextTooShort",
    "tooManyAttempts",
  ])
);

/**
 * The two passwords of the form. `passwords` has both once they can go to the server, and `refuse`
 * keeps what the server said about the current one until the next submit.
 */
export const PasswordForm = {
  RefusalSchema,
  State: validation.State,
  change: (field: PasswordField, password: Redacted.Redacted) =>
    validation.change(field, password),
  empty: () =>
    validation.init({ current: Redacted.make(""), next: Redacted.make("") }),
  passwords: (form: PasswordFormState) => validation.validate(form).value,
  problem: (
    i18n: Translator,
    form: PasswordFormState,
    field: PasswordField
  ) => {
    const { fields } = validation.validate(form);
    const count = missingCharacters(form.values.next);

    return problemOf(fields[field]).pipe(
      Option.map((problem) =>
        Match.value(problem).pipe(
          Match.when("nextTooShort", () =>
            i18n.text("form.passwordTooShort", { count })
          ),
          Match.when("tooManyAttempts", () =>
            i18n.text("form.tooManyAttempts")
          ),
          Match.orElse((other) =>
            profileTexts(i18n).text(`changePassword.${other}`)
          )
        )
      ),
      Option.getOrUndefined
    );
  },
  refuse: (refusal: typeof RefusalSchema.Type) =>
    validation.reject({ current: [refusal] }),
  submit: Fn.flow(validation.reject({ current: [] }), validation.submit),
};
