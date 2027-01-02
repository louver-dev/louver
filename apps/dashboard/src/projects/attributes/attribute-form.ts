import {
  AttributeDescriptionSchema,
  AttributeRefSchema,
  AttributeTypeSchema,
} from "@louver/contracts/sdk/contexts";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";
import * as Validation from "effect/ui/Validation";

import { fieldProblem } from "#dashboard/components/form/field-problem.ts";
import { isBlank } from "#dashboard/components/form/written-text.ts";
import { readTexts } from "#dashboard/domain/written-values.ts";

const TypeSchema = Schema.Literals(["values", ...AttributeTypeSchema.literals]);

type Type = typeof TypeSchema.Type;

const FieldSchema = Schema.Literals(["attribute", "kind", "values"]);

const isAttribute = Schema.is(AttributeRefSchema.fields.attribute);
const isKind = Schema.is(AttributeRefSchema.fields.kind);
const isDescription = Schema.is(AttributeDescriptionSchema);

const validation = Validation.make({
  attribute: {
    isEmpty: isBlank,
    required: "attributeMissing",
    rules: [
      [(text: string) => isAttribute(Str.trim(text)), "attributeInvalid"],
    ],
  },
  kind: {
    isEmpty: isBlank,
    required: "kindMissing",
    rules: [[(text: string) => isKind(Str.trim(text)), "kindInvalid"]],
  },
  type: { value: TypeSchema },
  values: {
    isEmpty: (text: string) => readTexts(text).length === 0,
    required: ({ type }: { readonly type: Type }) =>
      type === "values" && "valuesMissing",
    rules: [
      [
        (text: string, { type }: { readonly type: Type }) =>
          type !== "values" || isDescription(readTexts(text)),
        "valueTooLong",
      ],
    ],
  },
});

const problemOf = fieldProblem(
  Schema.Literals([
    "attributeInvalid",
    "attributeMissing",
    "kindInvalid",
    "kindMissing",
    "valueTooLong",
    "valuesMissing",
  ])
);

/** What a person writes about an attribute: its kind, its name, and which values it has. */
export const AttributeForm = {
  Field: FieldSchema,
  State: validation.State,
  Type: TypeSchema,
  change:
    (field: typeof FieldSchema.Type, text: string) =>
    (form: typeof validation.State.Type) =>
      validation.change(form, field, text),
  empty: () =>
    validation.init({
      attribute: "",
      kind: "user",
      type: "values",
      values: "",
    }),
  pick:
    (type: typeof TypeSchema.Type) => (form: typeof validation.State.Type) =>
      validation.change(form, "type", type),
  /** What is wrong with each field, as soon as the person should see it. */
  problems: (form: typeof validation.State.Type) => {
    const { attribute, kind, values } = validation.validate(form).fields;

    return {
      attribute: problemOf(attribute),
      kind: problemOf(kind),
      values: problemOf(values),
    };
  },
  submit: validation.submit,
  /** What to send, or nothing while a field is wrong. */
  value: (form: typeof validation.State.Type) =>
    Option.map(
      validation.validate(form).value,
      ({ attribute, kind, type, values }) => ({
        attribute: Str.trim(attribute),
        description: type === "values" ? readTexts(values) : type,
        kind: Str.trim(kind),
      })
    ),
};
