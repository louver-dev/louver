import { EntityKeySchema } from "@louver/contracts/key";
import { NameSchema } from "@louver/contracts/text";
import * as Fn from "effect/Function";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";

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
  name: {
    isEmpty: (name: string) => Str.isEmpty(Str.trim(name)),
    required: "nameMissing",
  },
} as const;

const decode = Schema.decodeOption(
  Schema.Struct({ key: EntityKeySchema, name: NameSchema })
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
 * What happens to the key when a person types into a field of a new thing. The key follows the name
 * until they write one of their own, and again after they clear it. Store `isKeyEdited`, and put
 * the `suggestedKey` into the form.
 */
export const keyAfter = (
  { isKeyEdited }: { readonly isKeyEdited: boolean },
  { field, text }: { readonly field: string; readonly text: string }
) => ({
  isKeyEdited: field === "key" ? Str.isNonEmpty(text) : isKeyEdited,
  suggestedKey:
    field === "name" && !isKeyEdited
      ? Option.some(keyFromName(text))
      : Option.none(),
});
