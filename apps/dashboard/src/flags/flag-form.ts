import type { ProjectFlagSchema } from "@louver/contracts/flag/flag";
import { MaintainerIdSchema, nobody } from "@louver/contracts/flag/maintainer";
import { TagsSchema } from "@louver/contracts/flag/tags";
import type { InvalidFlag } from "@louver/contracts/invalid-input";
import { DescriptionSchema, NameSchema } from "@louver/contracts/text";
import * as Arr from "effect/Array";
import * as Equal from "effect/Equal";
import * as Fn from "effect/Function";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";
import * as Struct from "effect/Struct";
import * as UiSchema from "effect/ui/UiSchema";
import * as Validation from "effect/ui/Validation";

import { fieldProblem } from "../components/form/field-problem.ts";
import {
  decodeNameAndKey,
  keyAfter,
  nameAndKeyRules,
} from "../components/form/name-and-key.ts";
import { readTexts, writeTexts } from "../domain/written-values.ts";
import { OwnVariants } from "./own-variants.ts";
import type { ServedVariants } from "./own-variants.ts";

const isName: (name: string) => boolean = Schema.is(NameSchema);

const isDescription: (text: string) => boolean = Schema.is(DescriptionSchema);

const readTags = (text: string) => Arr.dedupe(readTexts(text));

const isTags = Schema.is(TagsSchema);

const hasTags = (text: string) => isTags(readTags(text));

const validation = Validation.make({
  description: { rules: [[isDescription, "textInvalid"]] },
  key: nameAndKeyRules.key,
  name: { ...nameAndKeyRules.name, rules: [[isName, "textInvalid"]] },
  tags: { rules: [[hasTags, "tagsInvalid"]] },
});

const problemOf = fieldProblem(
  Schema.Literals([
    "keyInvalid",
    "keyMissing",
    "keyTaken",
    "nameMissing",
    "refused",
    "tagsInvalid",
    "textInvalid",
  ])
);

const FieldSchema = Schema.Literals(["description", "key", "name", "tags"]);

const KindSchema = Schema.Literals(["own", "toggle"]);

const FlagFormSchema = Schema.Struct({
  fields: validation.State,
  isClientSide: Schema.Boolean,
  isKeyEdited: Schema.Boolean,
  kind: KindSchema,
  maintainerId: MaintainerIdSchema,
  refusedMaintainerId: MaintainerIdSchema,
  variants: OwnVariants.Schema,
});

const Edit = UiSchema.TaggedEnum({
  AddedVariant: {},
  PickedKind: { kind: KindSchema },
  PickedMaintainer: { maintainerId: MaintainerIdSchema },
  PickedServed: { row: Schema.Natural, state: OwnVariants.State },
  RemovedVariant: { row: Schema.Natural },
  ToggledClientSide: {},
  TookTag: { text: Schema.String },
  Typed: { field: FieldSchema, text: Schema.String },
  TypedVariant: {
    part: OwnVariants.Part,
    row: Schema.Natural,
    text: Schema.String,
  },
});

export type FlagFormState = typeof FlagFormSchema.Type;

export type FlagFormField = typeof FieldSchema.Type;

const onAndOff = {
  defaultVariants: { off: "off", on: "on" },
  variants: [
    { id: "on", value: true },
    { id: "off", value: false },
  ],
} as const;

const isOnAndOff = ({ defaultVariants, variants }: ServedVariants) =>
  Equal.equals(defaultVariants, onAndOff.defaultVariants) &&
  Equal.equals(variants, onAndOff.variants);

const type = (flag: FlagFormState, field: FlagFormField, text: string) => {
  const { isKeyEdited, suggestedKey } = keyAfter(flag, { field, text });
  const fields = validation.change(flag.fields, field, text);

  return {
    ...flag,
    isKeyEdited,
    fields: Option.match(suggestedKey, {
      onNone: () => fields,
      onSome: (key) => validation.change(fields, "key", key),
    }),
  };
};

const servedBy = ({ kind, variants }: FlagFormState) =>
  kind === "own" ? OwnVariants.details(variants) : Option.some(onAndOff);

/** What a person has filled in for a flag. The key of a new flag follows the name until the person changes the key. */
export const FlagForm = {
  Edit,
  Schema: FlagFormSchema,
  /** The details to send, once every field is right. */
  details: (flag: FlagFormState) => {
    const { fields, isClientSide, maintainerId } = flag;

    return Option.all({
      named: Option.flatMap(validation.validate(fields).value, (values) =>
        decodeNameAndKey(values)
      ),
      served: servedBy(flag),
    }).pipe(
      Option.map(({ named, served }) =>
        Struct.assign(named, {
          maintainerId,
          clientSide: isClientSide,
          defaultVariants: served.defaultVariants,
          description: DescriptionSchema.make(fields.values.description),
          tags: readTags(fields.values.tags),
          variants: served.variants,
        })
      )
    );
  },
  edit: (edit: typeof Edit.Type) => (flag: FlagFormState) =>
    Edit.match(edit, {
      AddedVariant: () => ({
        ...flag,
        variants: OwnVariants.add(flag.variants),
      }),
      PickedKind: ({ kind }) => ({ ...flag, kind }),
      PickedMaintainer: ({ maintainerId }) => ({ ...flag, maintainerId }),
      PickedServed: ({ row, state }) => ({
        ...flag,
        variants: OwnVariants.serve(flag.variants, state, row),
      }),
      RemovedVariant: ({ row }) => ({
        ...flag,
        variants: OwnVariants.remove(flag.variants, row),
      }),
      ToggledClientSide: () => ({ ...flag, isClientSide: !flag.isClientSide }),
      TookTag: ({ text }) => type(flag, "tags", text),
      Typed: ({ field, text }) => type(flag, field, text),
      TypedVariant: (change) => ({
        ...flag,
        variants: OwnVariants.change(flag.variants, change),
      }),
    }),
  /** Tells if the server refused the person who is chosen as the maintainer. */
  isMaintainerRefused: ({ maintainerId, refusedMaintainerId }: FlagFormState) =>
    maintainerId !== nobody && maintainerId === refusedMaintainerId,
  /** What each part says, however the person wrote it: "shop,pay" and "shop, pay" are the same tags. */
  parts: (flag: FlagFormState) => {
    const { fields, isClientSide, maintainerId, variants } = flag;
    const { description, name, tags } = fields.values;

    return {
      description,
      clientSide: isClientSide,
      maintainer: maintainerId,
      name: Str.trim(name),
      tags: readTags(tags),
      variants: Option.getOrElse(servedBy(flag), () => variants),
    };
  },
  empty: () =>
    FlagFormSchema.make({
      fields: validation.init({
        description: "",
        key: "",
        name: "",
        tags: "",
      }),
      isClientSide: false,
      isKeyEdited: false,
      kind: "toggle",
      maintainerId: nobody,
      refusedMaintainerId: nobody,
      variants: OwnVariants.empty(),
    }),
  /** Opens the details of a flag for changes. Its key stays as it is. */
  open: (flag: typeof ProjectFlagSchema.Type) =>
    FlagFormSchema.make({
      fields: validation.init({
        description: flag.description,
        key: flag.key,
        name: flag.name,
        tags: writeTexts(flag.tags),
      }),
      isClientSide: flag.clientSide,
      isKeyEdited: true,
      kind: isOnAndOff(flag) ? "toggle" : "own",
      maintainerId: flag.maintainerId,
      refusedMaintainerId: nobody,
      variants: OwnVariants.edit(flag),
    }),
  problem: (flag: FlagFormState, field: FlagFormField) => {
    const { fields } = validation.validate(flag.fields);

    return problemOf(fields[field]);
  },
  /** Marks the fields that the server refused. */
  refuse: (flag: FlagFormState, issues: InvalidFlag["issues"]) => {
    const paths = Arr.map(issues, ({ path }) => path);

    const isRefused = (field: FlagFormField | "maintainerId") =>
      Arr.some(paths, ([first]) => first === field);

    const refusalOf = (field: FlagFormField) =>
      isRefused(field) ? ["refused"] : [];

    return {
      ...flag,
      fields: validation.reject(flag.fields, {
        description: refusalOf("description"),
        key: refusalOf("key"),
        name: refusalOf("name"),
        tags: refusalOf("tags"),
      }),
      refusedMaintainerId: isRefused("maintainerId")
        ? flag.maintainerId
        : nobody,
      variants: OwnVariants.refuse(flag.variants, paths),
    };
  },
  refuseKey: (flag: FlagFormState) => ({
    ...flag,
    fields: validation.reject(flag.fields, { key: ["keyTaken"] }),
  }),
  submit: (flag: FlagFormState) => ({
    ...flag,
    fields: Fn.pipe(
      flag.fields,
      validation.reject({ description: [], key: [], name: [], tags: [] }),
      validation.submit
    ),
    refusedMaintainerId: nobody,
    variants: OwnVariants.check(flag.variants),
  }),
};
