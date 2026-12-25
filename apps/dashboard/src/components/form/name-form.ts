import { NameSchema } from "@louver/contracts/text";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";
import * as Validation from "effect/ui/Validation";

import { fieldProblem } from "./field-problem.ts";
import { isBlank } from "./written-text.ts";

const validation = Validation.make({
  name: {
    isEmpty: isBlank,
    required: "nameMissing",
  },
});

const problemOf = fieldProblem(Schema.Literals(["nameMissing"]));
const decodeName = Schema.decodeOption(NameSchema);

export type NameFormState = typeof validation.State.Type;

/** The field for a name that must not be empty. */
export const NameForm = {
  State: validation.State,
  change: (form: NameFormState, name: string) =>
    validation.change(form, "name", name),
  init: (name: string) => validation.init({ name }),
  /** What is wrong with the name, as soon as the user should see it. */
  problem: (form: NameFormState) =>
    problemOf(validation.validate(form).fields.name),
  submit: validation.submit,
  /** The name without spaces around it. */
  value: (form: NameFormState) =>
    Option.flatMap(validation.validate(form).value, ({ name }) =>
      decodeName(Str.trim(name))
    ),
};
