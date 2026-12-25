import { TextField } from "@louver/ui/field";
import * as Fn from "effect/Function";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import type * as Html from "effect/ui/html/Html";
import * as Validation from "effect/ui/Validation";

import { fieldProblem } from "../../components/form/field-problem.ts";
import {
  decodeNameAndKey,
  keyAfter,
  nameAndKeyRules,
} from "../../components/form/name-and-key.ts";
import { settingsTexts } from "../../texts/areas/settings/settings-texts.ts";
import type { Translator } from "../../texts/i18n.ts";

const validation = Validation.make(nameAndKeyRules);

const problemOf = fieldProblem(
  Schema.Literals(["keyInvalid", "keyMissing", "keyTaken", "nameMissing"])
);

const FieldSchema = Schema.Literals(["key", "name"]);

/** One of the two fields. */
export type NameAndKeyField = typeof FieldSchema.Type;

const StateSchema = Schema.Struct({
  fields: validation.State,
  isKeyEdited: Schema.Boolean,
});

export type NameAndKeyState = typeof StateSchema.Type;

/** The name and the key of something new. The key follows the name until the person writes their own. */
export const NameAndKeyForm = {
  Field: FieldSchema,
  State: StateSchema,
  change: (form: NameAndKeyState, field: NameAndKeyField, text: string) => {
    const { isKeyEdited, suggestedKey } = keyAfter(form, { field, text });
    const fields = validation.change(form.fields, field, text);

    return {
      fields: Option.match(suggestedKey, {
        onNone: () => fields,
        onSome: (key) => validation.change(fields, "key", key),
      }),
      isKeyEdited,
    };
  },
  empty: () => ({
    fields: validation.init({ key: "", name: "" }),
    isKeyEdited: false,
  }),
  /** Marks the key after the server said that something else has it. */
  refuseKey: ({ fields, isKeyEdited }: NameAndKeyState) => ({
    fields: Fn.pipe(fields, validation.reject({ key: ["keyTaken"] })),
    isKeyEdited,
  }),
  submit: ({ fields, isKeyEdited }: NameAndKeyState) => ({
    fields: Fn.pipe(fields, validation.reject({ key: [] }), validation.submit),
    isKeyEdited,
  }),
  /** The name and the key to send, or nothing while one of them is wrong. */
  value: ({ fields }: NameAndKeyState) =>
    Option.flatMap(validation.validate(fields).value, decodeNameAndKey),
};

/** The two fields of a `NameAndKeyForm`. */
export const NameAndKeyFields = <M>(
  html: Html.H<M>,
  options: {
    readonly form: NameAndKeyState;
    readonly i18n: Translator;
    readonly onChange: (field: NameAndKeyField, text: string) => M;
  }
) => {
  const { form, i18n, onChange } = options;
  const texts = settingsTexts(i18n);
  const { fields } = validation.validate(form.fields);

  const shared = (field: NameAndKeyField) => ({
    error: problemOf(fields[field]).pipe(
      Option.map((problem) => texts.text(`environments.${problem}`)),
      Option.getOrUndefined
    ),
    key: field,
    label: texts.text(`environments.${field}`),
    onUpdate: (text: string) => onChange(field, text),
    value: form.fields.values[field],
  });

  return [
    TextField(html, {
      ...shared("name"),
      element: html.input.attr("autocomplete", "off"),
    }),
    TextField(html, {
      ...shared("key"),
      element: html.input
        .attrs({
          autocapitalize: "none",
          autocomplete: "off",
          autocorrect: "off",
          spellcheck: "false",
        })
        .class("font-mono"),
      hint: texts.text("environments.keyHint"),
    }),
  ];
};
