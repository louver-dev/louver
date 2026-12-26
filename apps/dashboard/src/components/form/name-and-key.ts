import { EntityKeySchema } from "@louver/contracts/key";
import { NewNameSchema } from "@louver/contracts/new-text";
import { DescriptionSchema, NameSchema } from "@louver/contracts/text";
import * as Fn from "effect/Function";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";

import { isShortDescription, nameRules } from "./written-text.ts";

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

const isKey: (key: string) => boolean = Schema.is(EntityKeySchema);

/** The rules for the name and the key of something new. Spread them into `Validation.make`. */
export const nameAndKeyRules = {
  key: { required: "keyMissing", rules: [[isKey, "keyInvalid"]] },
  name: nameRules,
} as const;

const isName: (name: string) => boolean = Schema.is(NameSchema);

const isDescription: (text: string) => boolean = Schema.is(DescriptionSchema);

/** `nameAndKeyRules`, and the rules for a description next to them. */
export const detailsRules = {
  ...nameAndKeyRules,
  description: {
    rules: [
      [isShortDescription, "descriptionTooLong"],
      [isDescription, "textInvalid"],
    ],
  },
  name: { ...nameRules, rules: [...nameRules.rules, [isName, "textInvalid"]] },
} as const;

const decode = Schema.decodeOption(
  Schema.Struct({ key: EntityKeySchema, name: NewNameSchema })
);

/** The name without spaces around it and the key to send, or nothing if one of them breaks the rules. */
export const decodeNameAndKey = ({
  key,
  name,
}: {
  readonly key: string;
  readonly name: string;
}) => decode({ key, name: Str.trim(name) });

/**
 * Puts what a person types into the form for a new thing. The key follows the name until they write
 * one of their own, and again after they clear it.
 */
export const typeInto = <F, N extends string>(
  { form, isKeyEdited }: { readonly form: F; readonly isKeyEdited: boolean },
  options: {
    /** Puts a text into one field, such as `change` of `Validation`. */
    readonly change: (form: F, field: N | "key", text: string) => F;
    readonly field: N | "key";
    readonly text: string;
  }
) => {
  const { change, field, text } = options;
  const next = change(form, field, text);

  return field === "name" && !isKeyEdited
    ? { form: change(next, "key", keyFromName(text)), isKeyEdited }
    : {
        form: next,
        isKeyEdited: field === "key" ? Str.isNonEmpty(text) : isKeyEdited,
      };
};
