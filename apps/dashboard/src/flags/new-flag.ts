import type { InvalidFlag } from "@louver/contracts/invalid-input";
import { DescriptionSchema, NameSchema } from "@louver/contracts/text";
import * as Arr from "effect/Array";
import * as Fn from "effect/Function";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";
import * as Struct from "effect/Struct";
import * as UiSchema from "effect/ui/UiSchema";
import * as Validation from "effect/ui/Validation";

import { fieldProblem } from "../components/field-problem.ts";
import {
  decodeNameAndKey,
  nameAndKeyRules,
} from "../components/name-and-key.ts";
import { OwnVariants } from "./own-variants.ts";

const maxKeyLength = 128;

const keyFromName = (name: string) =>
  Fn.pipe(
    name,
    Str.toLowerCase,
    Str.replaceAll("ä", "ae"),
    Str.replaceAll("ö", "oe"),
    Str.replaceAll("ü", "ue"),
    Str.replaceAll("ß", "ss"),
    Str.normalize("NFD"),
    Str.replaceAll(/\p{Mark}/gu, ""),
    Str.replaceAll(/[^a-z0-9]+/gu, "-"),
    Str.replace(/^-/u, ""),
    Str.takeLeft(maxKeyLength),
    Str.replace(/-$/u, "")
  );

const isName: (name: string) => boolean = Schema.is(NameSchema);

const isDescription: (text: string) => boolean = Schema.is(DescriptionSchema);

const validation = Validation.make({
  description: { rules: [[isDescription, "textInvalid"]] },
  key: nameAndKeyRules.key,
  name: { ...nameAndKeyRules.name, rules: [[isName, "textInvalid"]] },
});

const problemOf = fieldProblem(
  Schema.Literals([
    "keyInvalid",
    "keyMissing",
    "keyTaken",
    "nameMissing",
    "refused",
    "textInvalid",
  ])
);

const FieldSchema = Schema.Literals(["description", "key", "name"]);

const KindSchema = Schema.Literals(["own", "toggle"]);

const NewFlagSchema = Schema.Struct({
  fields: validation.State,
  isClientSide: Schema.Boolean,
  isKeyEdited: Schema.Boolean,
  kind: KindSchema,
  variants: OwnVariants.Schema,
});

const Edit = UiSchema.TaggedEnum({
  AddedVariant: {},
  PickedKind: { kind: KindSchema },
  PickedServed: { row: Schema.Natural, state: OwnVariants.State },
  RemovedVariant: { row: Schema.Natural },
  ToggledClientSide: {},
  Typed: { field: FieldSchema, text: Schema.String },
  TypedVariant: {
    part: OwnVariants.Part,
    row: Schema.Natural,
    text: Schema.String,
  },
});

export type NewFlagState = typeof NewFlagSchema.Type;

export type NewFlagField = typeof FieldSchema.Type;

const onAndOff = {
  defaultVariants: { off: "off", on: "on" },
  variants: [
    { id: "on", value: true },
    { id: "off", value: false },
  ],
} as const;

const type = (flag: NewFlagState, field: NewFlagField, text: string) => {
  const fields = validation.change(flag.fields, field, text);

  if (field === "key") {
    return { ...flag, fields, isKeyEdited: Str.isNonEmpty(text) };
  }

  return {
    ...flag,
    fields:
      field === "description" || flag.isKeyEdited
        ? fields
        : validation.change(fields, "key", keyFromName(text)),
  };
};

/** What a person has filled in for a new flag. The key follows the name until the person changes the key. */
export const NewFlag = {
  Edit,
  Schema: NewFlagSchema,
  /** The details to send, once every field is right. */
  details: ({ fields, isClientSide, kind, variants }: NewFlagState) =>
    Option.all({
      named: Option.flatMap(validation.validate(fields).value, (values) =>
        decodeNameAndKey(values)
      ),
      served:
        kind === "own" ? OwnVariants.details(variants) : Option.some(onAndOff),
    }).pipe(
      Option.map(({ named, served }) =>
        Struct.assign(named, {
          clientSide: isClientSide,
          defaultVariants: served.defaultVariants,
          description: DescriptionSchema.make(fields.values.description),
          tags: [],
          variants: served.variants,
        })
      )
    ),
  edit: (flag: NewFlagState, edit: typeof Edit.Type) =>
    Edit.match(edit, {
      AddedVariant: () => ({
        ...flag,
        variants: OwnVariants.add(flag.variants),
      }),
      PickedKind: ({ kind }) => ({ ...flag, kind }),
      PickedServed: ({ row, state }) => ({
        ...flag,
        variants: OwnVariants.serve(flag.variants, state, row),
      }),
      RemovedVariant: ({ row }) => ({
        ...flag,
        variants: OwnVariants.remove(flag.variants, row),
      }),
      ToggledClientSide: () => ({ ...flag, isClientSide: !flag.isClientSide }),
      Typed: ({ field, text }) => type(flag, field, text),
      TypedVariant: (change) => ({
        ...flag,
        variants: OwnVariants.change(flag.variants, change),
      }),
    }),
  empty: () =>
    NewFlagSchema.make({
      fields: validation.init({ description: "", key: "", name: "" }),
      isClientSide: false,
      isKeyEdited: false,
      kind: "toggle",
      variants: OwnVariants.empty(),
    }),
  problem: (flag: NewFlagState, field: NewFlagField) => {
    const { fields } = validation.validate(flag.fields);

    return problemOf(fields[field]);
  },
  /** Marks the fields that the server refused. */
  refuse: (flag: NewFlagState, issues: InvalidFlag["issues"]) => {
    const paths = Arr.map(issues, ({ path }) => path);

    const refusalOf = (field: NewFlagField) =>
      Arr.some(paths, ([first]) => first === field) ? ["refused"] : [];

    return {
      ...flag,
      fields: validation.reject(flag.fields, {
        description: refusalOf("description"),
        key: refusalOf("key"),
        name: refusalOf("name"),
      }),
      variants: OwnVariants.refuse(flag.variants, paths),
    };
  },
  refuseKey: (flag: NewFlagState) => ({
    ...flag,
    fields: validation.reject(flag.fields, { key: ["keyTaken"] }),
  }),
  submit: (flag: NewFlagState) => ({
    ...flag,
    fields: Fn.pipe(
      flag.fields,
      validation.reject({ description: [], key: [], name: [] }),
      validation.submit
    ),
    variants: OwnVariants.check(flag.variants),
  }),
};
