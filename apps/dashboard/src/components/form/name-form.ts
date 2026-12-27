import { NewNameSchema } from "@louver/contracts/new-text";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";
import * as Validation from "effect/ui/Validation";

import { fieldProblem } from "./field-problem.ts";
import { nameRules } from "./written-text.ts";

const validation = Validation.make({ name: nameRules });

const problemOf = fieldProblem(Schema.Literals(["nameMissing", "nameTooLong"]));
const decodeName = Schema.decodeOption(NewNameSchema);

export type NameFormState = typeof validation.State.Type;

const nameToSend = (form: NameFormState) =>
  Option.flatMap(validation.validate(form).value, ({ name }) =>
    decodeName(Str.trim(name))
  );

/** The field for a name that must not be empty. */
export const NameForm = {
  State: validation.State,
  change: (name: string) => (form: NameFormState) =>
    validation.change(form, "name", name),
  /** The form after somebody else changed the saved name. It keeps what the person typed. */
  follow:
    ({
      name,
      previous,
    }: {
      readonly name: string;
      readonly previous: string;
    }) =>
    (form: NameFormState) =>
      form.values.name === previous ? validation.init({ name }) : form,
  init: (name: string) => validation.init({ name }),
  /** What is wrong with the name, as soon as the user should see it. */
  problem: (form: NameFormState) =>
    problemOf(validation.validate(form).fields.name),
  /** The form after the person sent it, so that it shows what is wrong, and the name to send if there is one. */
  send: (form: NameFormState) => {
    const sent = validation.submit(form);

    return { form: sent, name: nameToSend(sent) };
  },
  submit: validation.submit,
  /** The name without spaces around it. */
  value: nameToSend,
};
