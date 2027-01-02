import * as Schema from "effect/Schema";

import { KeySchema, recordByKey } from "#contracts/key.ts";
import { StoredTextSchema, isStorable } from "#contracts/text/text.ts";

const longestText = 256;

const isShort = Schema.isMaxLength(longestText);

const isNotKey = Schema.isPattern(/^(?!key$)/u, {
  expected: "another name than `key`, because every user has a key",
});

/** What the values of an attribute are, if an app does not list them. */
export const AttributeTypeSchema = Schema.Literals([
  "boolean",
  "number",
  "text",
]);

export type AttributeType = typeof AttributeTypeSchema.Type;

/** What an app says about an attribute of its users: its type, or all texts that it can have, at least one. */
export const AttributeDescriptionSchema = Schema.Union([
  AttributeTypeSchema,
  Schema.Array(Schema.String.check(isStorable, isShort)).check(
    Schema.isMinLength(1)
  ),
]);

const AttributeNameSchema = StoredTextSchema.check(isShort, isNotKey);

/** An attribute and the kind that has it, such as the `plan` of a `user`. */
export const AttributeRefSchema = Schema.Struct({
  attribute: AttributeNameSchema,
  kind: KeySchema,
});

/** The attributes of each kind, such as `user` and `team`. An app sends this to Louver. It has names from the code of the app, and no data of a user. */
export const DescribedContextsSchema = recordByKey(
  Schema.Record(Schema.String, AttributeDescriptionSchema).check(
    Schema.isPropertyNames(AttributeNameSchema)
  )
);

/** The project has so many attributes and values that Louver stores no new ones. */
export class TooManyAttributes extends Schema.TaggedError<
  TooManyAttributes,
  { readonly brand: unique symbol }
>()("TooManyAttributes", {}) {}
