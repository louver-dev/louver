import * as Fn from "effect/Function";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import type * as Html from "effect/ui/html/Html";
import * as Validation from "effect/ui/Validation";

import { fieldProblem } from "#dashboard/components/form/field-problem.ts";
import {
  decodeNameAndKey,
  nameAndKeyRules,
  typeInto,
} from "#dashboard/components/form/name-and-key.ts";
import { NameAndKeyFields } from "#dashboard/components/form/naming-fields.ts";
import { settingsTexts } from "#dashboard/texts/areas/settings/settings-texts.ts";
import type { Translator } from "#dashboard/texts/i18n.ts";

const validation = Validation.make(nameAndKeyRules);

const problemOf = fieldProblem(
  Schema.Literals([
    "keyInvalid",
    "keyMissing",
    "keyTaken",
    "nameMissing",
    "nameTaken",
    "nameTooLong",
  ])
);

const FieldSchema = Schema.Literals(["key", "name"]);

/** One of the two fields. */
export type NameAndKeyField = typeof FieldSchema.Type;

const StateSchema = Schema.Struct({
  form: validation.State,
  isKeyEdited: Schema.Boolean,
});

/** What the person has written, and whether the key is their own. */
export type NameAndKeyState = typeof StateSchema.Type;

/** The name and the key of something new. The key follows the name until the person writes their own. */
export const NameAndKeyForm = {
  Field: FieldSchema,
  State: StateSchema,
  change: (state: NameAndKeyState, field: NameAndKeyField, text: string) =>
    typeInto(state, { field, text, change: validation.change }),
  empty: () => ({
    form: validation.init({ key: "", name: "" }),
    isKeyEdited: false,
  }),
  /** Marks the field that the server refused, because something else has this key or this name. */
  refuse:
    (field: NameAndKeyField) =>
    ({ form, isKeyEdited }: NameAndKeyState) => ({
      form: Fn.pipe(form, validation.reject({ [field]: [`${field}Taken`] })),
      isKeyEdited,
    }),
  submit: ({ form, isKeyEdited }: NameAndKeyState) => ({
    form: Fn.pipe(
      form,
      validation.reject({ key: [], name: [] }),
      validation.submit
    ),
    isKeyEdited,
  }),
  /** The name and the key to send, or nothing while one of them is wrong. */
  value: ({ form }: NameAndKeyState) =>
    Option.flatMap(validation.validate(form).value, decodeNameAndKey),
};

/** The two fields of a `NameAndKeyForm` for an environment. */
export const EnvironmentFields = <M>(
  html: Html.H<M>,
  options: {
    readonly form: NameAndKeyState;
    readonly i18n: Translator;
    readonly onChange: (field: NameAndKeyField, text: string) => M;
  }
) => {
  const { form } = options.form;
  const texts = settingsTexts(options.i18n);
  const { fields } = validation.validate(form);

  return NameAndKeyFields(html, {
    fieldOf: (field) => ({
      error: problemOf(fields[field]).pipe(
        Option.map((problem) => texts.text(`environments.${problem}`)),
        Option.getOrUndefined
      ),
      label: texts.text(`environments.${field}`),
      onUpdate: (text) => options.onChange(field, text),
      value: form.values[field],
    }),
    keyHint: texts.text("environments.keyHint"),
  });
};
