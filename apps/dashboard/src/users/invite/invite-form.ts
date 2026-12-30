import { NewNameSchema } from "@louver/contracts/new-text";
import { EmailSchema } from "@louver/contracts/user/user";
import * as Fn from "effect/Function";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";
import * as Validation from "effect/ui/Validation";

import { fieldProblem } from "#dashboard/components/form/field-problem.ts";
import {
  isBlank,
  isEmail,
  nameRules,
} from "#dashboard/components/form/written-text.ts";

const validation = Validation.make({
  email: {
    isEmpty: isBlank,
    required: "emailMissing",
    rules: [[isEmail, "emailInvalid"]],
  },
  name: nameRules,
});

const problemOf = fieldProblem(
  Schema.Literals([
    "emailInvalid",
    "emailMissing",
    "emailTaken",
    "nameMissing",
    "nameTooLong",
  ])
);

const decode = Schema.decodeOption(
  Schema.Struct({ email: EmailSchema, name: NewNameSchema })
);

export type InviteFormState = typeof validation.State.Type;

/** The name and the email of a new user. */
export const InviteForm = {
  State: validation.State,
  change: validation.change,
  /** The name and the email, ready to send. */
  details: (form: InviteFormState) =>
    Option.flatMap(validation.validate(form).value, ({ email, name }) =>
      decode({ email, name: Str.trim(name) })
    ),
  empty: () => validation.init({ email: "", name: "" }),
  /** What is wrong with a field, as soon as the user should see it. */
  problem: (form: InviteFormState, field: "email" | "name") => {
    const { fields } = validation.validate(form);

    return problemOf(fields[field]);
  },
  submit: Fn.flow(validation.reject({ email: [] }), validation.submit),
  /** Somebody else has this email. */
  taken: validation.reject({ email: ["emailTaken"] }),
};
