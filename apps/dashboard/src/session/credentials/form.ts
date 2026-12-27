import { passwordLength } from "@louver/contracts/user/credentials";
import * as Arr from "effect/Array";
import * as Fn from "effect/Function";
import * as Option from "effect/Option";
import * as Redacted from "effect/Redacted";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";
import * as Validation from "effect/ui/Validation";

import { fieldProblem } from "../../components/form/field-problem.ts";
import {
  isBlank,
  isEmail,
  nameRules,
} from "../../components/form/written-text.ts";
import { isAppCode } from "../../domain/session/app-code.ts";
import type { Translator } from "../../texts/i18n.ts";
import { CredentialsSchema, StepSchema, fieldsOf } from "./fields.ts";
import type { FieldSchema, Step } from "./fields.ts";
import { ProblemSchema, problemText } from "./problems.ts";
import type { Problem } from "./problems.ts";

export type Field = typeof FieldSchema.Type;

const requiredFor =
  (field: Field, problem: Problem) =>
  ({ step }: { readonly step: Step }) =>
    Arr.contains<Field>(fieldsOf[step], field) && problem;

const missingCode = {
  "app-code": "appMissing",
  "backup-code": "backupMissing",
  password: false,
  setup: "codeMissing",
  "sign-in": false,
} as const;

const missingCharacters = (password: Redacted.Redacted) =>
  passwordLength.minimum - password.pipe(Redacted.value, Str.length);

const validation = Validation.make(
  {
    code: {
      required: ({ step }) => missingCode[step],
      rules: [
        [
          (code, { step }) => step !== "app-code" || isAppCode(code),
          "appIncomplete",
        ],
      ],
      value: CredentialsSchema.fields.code,
    },
    email: {
      isEmpty: isBlank,
      required: requiredFor("email", "emailMissing"),
      rules: [[isEmail, "emailInvalid"]],
    },
    isTrusted: { value: Schema.Boolean },
    name: { ...nameRules, required: requiredFor("name", "nameMissing") },
    password: {
      required: requiredFor("password", "passwordMissing"),
      rules: [
        [
          (password, { step }) =>
            step === "sign-in" || missingCharacters(password) <= 0,
          "passwordTooShort",
        ],
      ],
      value: CredentialsSchema.fields.password,
    },
    step: { value: StepSchema },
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

const empty = Redacted.make("");

const toStep = (step: Step) => (form: Form) =>
  validation.init({
    ...form.values,
    step,
    code: empty,
    isTrusted: step !== "sign-in" && form.values.isTrusted,
    password: empty,
  });

const refusedField = (step: Step, problem: Problem) =>
  problem === "codeWrong" ? "code" : Arr.lastNonEmpty(fieldsOf[step]);

const removeProblem = reject({ code: [], password: [] });

/**
 * The content of the form and what is wrong with it. `blank` starts it, `change` and `leave`
 * follow the user, and `reject` stores what the server found until the user changes the field
 * or sends the form again. `toStep` goes on to another step with the same email.
 * `problem` is the text for a field, and `readyQuarters` is how much of the form is ready.
 */
export const CredentialsForm = {
  blank: (step: Step) =>
    validation.init({
      step,
      code: empty,
      email: "",
      isTrusted: false,
      name: "",
      password: empty,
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
    const fields = fieldsOf[form.values.step];
    const ready = Arr.countBy(fields, (field) => passes(form, field));

    return Math.round((quarters * ready) / Arr.length(fields));
  },

  reject: (problem: Problem) => (form: Form) => {
    const next = problem === "over" ? toStep("sign-in")(form) : form;

    return reject(next, {
      [refusedField(next.values.step, problem)]: [problem],
    });
  },

  submit: Fn.flow(removeProblem, submit),

  change,
  toStep,
  removeProblem,
  State,
  validate,
};
