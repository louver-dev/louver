import { DescriptionSchema } from "@louver/contracts/text";
import * as Fn from "effect/Function";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";
import * as Struct from "effect/Struct";
import * as Validation from "effect/ui/Validation";

import { fieldProblem } from "../components/field-problem.ts";
import {
  decodeNameAndKey,
  nameAndKeyRules,
} from "../components/name-and-key.ts";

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

const validation = Validation.make(nameAndKeyRules);

const problemOf = fieldProblem(
  Schema.Literals(["keyInvalid", "keyMissing", "keyTaken", "nameMissing"])
);

const onAndOff = {
  clientSide: false,
  defaultVariants: { off: "off", on: "on" },
  description: DescriptionSchema.make(""),
  tags: [],
  variants: [
    { id: "on", value: true },
    { id: "off", value: false },
  ],
} as const;

const NewFlagSchema = Schema.Struct({
  fields: validation.State,
  isKeyEdited: Schema.Boolean,
});

export type NewFlagState = typeof NewFlagSchema.Type;

export type NewFlagField = "key" | "name";

/** What a person has typed for a new flag. The key follows the name until the person changes the key. */
export const NewFlag = {
  Schema: NewFlagSchema,
  change: (flag: NewFlagState, field: NewFlagField, value: string) => {
    const fields = validation.change(flag.fields, field, value);

    if (field === "key") {
      return { fields, isKeyEdited: Str.isNonEmpty(value) };
    }

    return {
      ...flag,
      fields: flag.isKeyEdited
        ? fields
        : validation.change(fields, "key", keyFromName(value)),
    };
  },
  /** The details to send, once every field is right. */
  details: ({ fields }: NewFlagState) =>
    validation
      .validate(fields)
      .value.pipe(
        Option.flatMap(decodeNameAndKey),
        Option.map(Struct.assign(onAndOff))
      ),
  empty: () => ({
    fields: validation.init({ key: "", name: "" }),
    isKeyEdited: false,
  }),
  problem: (flag: NewFlagState, field: NewFlagField) => {
    const { fields } = validation.validate(flag.fields);

    return problemOf(fields[field]);
  },
  refuseKey: (flag: NewFlagState) => ({
    ...flag,
    fields: validation.reject(flag.fields, { key: ["keyTaken"] }),
  }),
  submit: (flag: NewFlagState) => ({
    ...flag,
    fields: Fn.pipe(
      flag.fields,
      validation.reject({ key: [] }),
      validation.submit
    ),
  }),
};
