import { passwordLength } from "@louver/contracts/user/credentials";
import { EmailSchema } from "@louver/contracts/user/user";
import * as Arr from "effect/Array";
import * as Fn from "effect/Function";
import * as Option from "effect/Option";
import * as Redacted from "effect/Redacted";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";
import * as Validation from "effect/ui/Validation";

import { fieldProblem } from "../../components/form/field-problem.ts";
import type { Translator } from "../../texts/i18n.ts";
import { CredentialsSchema, PurposeSchema, fieldsOf } from "./fields.ts";
import type { Field } from "./fields.ts";
import { ProblemSchema, problemText } from "./problems.ts";
import type { Problem } from "./problems.ts";

export type Purpose = typeof PurposeSchema.Type;

const requiredFor =
  (field: Field, problem: Problem) =>
  ({ purpose }: { readonly purpose: Purpose }) =>
    Arr.contains<Field>(fieldsOf[purpose], field) && problem;

const isBlank = (text: string) => Str.isEmpty(Str.trim(text));

const isEmail = (text: string) =>
  Option.isSome(Schema.decodeOption(EmailSchema)(text));

const missingCharacters = (password: Redacted.Redacted) =>
  passwordLength.minimum - password.pipe(Redacted.value, Str.length);

const validation = Validation.make(
  {
    code: {
      required: requiredFor("code", "codeMissing"),
      value: CredentialsSchema.fields.code,
    },
    email: {
      isEmpty: isBlank,
      required: requiredFor("email", "emailMissing"),
      rules: [[isEmail, "emailInvalid"]],
    },
    name: { isEmpty: isBlank, required: requiredFor("name", "nameMissing") },
    password: {
      required: requiredFor("password", "passwordMissing"),
      rules: [
        [
          (password, { purpose }) =>
            purpose === "sign-in" || missingCharacters(password) <= 0,
          "passwordTooShort",
        ],
      ],
      value: CredentialsSchema.fields.password,
    },
    purpose: { value: PurposeSchema },
  },
  { mode: "onBlur" }
);

export type Form = typeof validation.State.Type;

const { blur, change, passes, reject, State, submit, validate } = validation;

const problemOf = fieldProblem(ProblemSchema);
const quarters = 4;

const fieldOf = (form: Form, field: Field) => {
  const { fields } = validate(form);
  const { [field]: state } = fields;

  return state;
};

const removeProblem = reject({ code: [], password: [] });

/**
 * The content of the form and what is wrong with it. `blank` starts it, `change` and `leave`
 * follow the user, and `reject` stores what the server found until the user changes the field
 * or sends the form again.
 * `problem` is the text for a field, and `readyQuarters` is how much of the form is ready.
 */
export const CredentialsForm = {
  blank: (purpose: Purpose) =>
    validation.init({
      code: Redacted.make(""),
      email: "",
      name: "",
      password: Redacted.make(""),
      purpose,
    }),

  leave: (form: Form, field: Field) =>
    fieldOf(form, field).empty ? form : blur(form, field),

  problem: (i18n: Translator, form: Form, field: Field) =>
    problemOf(fieldOf(form, field)).pipe(
      Option.map((problem) =>
        problemText(i18n, problem, missingCharacters(form.values.password))
      ),
      Option.getOrUndefined
    ),

  readyQuarters: (form: Form) => {
    const fields = fieldsOf[form.values.purpose];
    const ready = Arr.countBy(fields, (field) => passes(form, field));

    return Math.round((quarters * ready) / Arr.length(fields));
  },

  reject: (problem: Problem) =>
    reject(
      problem === "codeWrong" ? { code: [problem] } : { password: [problem] }
    ),

  submit: Fn.flow(removeProblem, submit),

  change,
  removeProblem,
  State,
  validate,
};
