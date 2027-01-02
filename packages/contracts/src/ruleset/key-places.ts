import * as Schema from "effect/Schema";

import { EntityKeySchema, KeySchema } from "#contracts/key.ts";
import { NameSchema, StoredTextSchema } from "#contracts/text/text.ts";

const AttributeSchema = Schema.Struct({
  attribute: StoredTextSchema,
  kind: KeySchema,
});

const ContextKeySchema = Schema.Struct({
  key: StoredTextSchema,
  kind: KeySchema,
});

/** A key that has to go. It always goes from the lists of its kind, and from the rules about the attribute `key` of this kind. `attributes` are the others that can have the same text, such as `email`. */
export const UnwantedKeySchema = Schema.Struct({
  ...ContextKeySchema.fields,
  attributes: Schema.Union([
    Schema.Literal("all"),
    Schema.Array(AttributeSchema),
  ]),
});

const NamedSchema = Schema.Struct({ key: EntityKeySchema, name: NameSchema });

/** A flag or a segment. */
export const ThingSchema = Schema.Struct({
  ...NamedSchema.fields,
  project: NamedSchema,
  type: Schema.Literals(["flag", "segment"]),
});

/** Where a key is in all projects. */
export const PlacesSchema = Schema.Struct({
  /** The attributes that have the same text in a rule. Pass the ones that mean the key as `attributes`. */
  attributes: Schema.Array(AttributeSchema),
  /** The same key of another kind, and other spellings such as `Ada@Example.com`, or the key with a space or a line break around it. They stay. */
  similar: Schema.Array(ContextKeySchema),
  /** Changes with every change in a project, and belongs to this key with these attributes. */
  state: Schema.String,
  /** The flags and segments with the text in their own key, name, description, tags or variants, and those with a version that has it as the name of a variant, a segment or an attribute, or as a number that a rule compares with. It stays there. This does not list a longer value with the key as a part, such as `user:4711` in a rule, and no value that an app described in its code. */
  texts: Schema.Array(ThingSchema),
  /** The flags and segments that lose the key: in the version that an environment uses now, and in how many older versions. */
  things: Schema.Array(
    Schema.Struct({
      ...ThingSchema.fields,
      /** What goes from each environment: entries in lists, and rules that only matched this key. `changedRules` stay, but without the key. `rulesAboutParts` are the ones of both that also matched other people, because they look for the key as a part of a text, for example with `contains`. These people can get another value. The same goes for an attribute that several people share, such as `managerId`, but no number counts that. */
      inUse: Schema.Array(
        Schema.Struct({
          changedRules: Schema.Natural,
          deletedRules: Schema.Natural,
          entries: Schema.Natural,
          environment: NameSchema,
          rulesAboutParts: Schema.Natural,
        })
      ),
      olderVersions: Schema.Natural,
    })
  ),
});

/** How the delete ended. `isGone` is `true` if the same search would find nothing to delete at the end, in any version: the key is in no list of this kind, in no rule about the `key` of this kind or about the given `attributes`, and in no id of a rule in these versions. Other kinds, other attributes and the places in `texts` still have it. It is `false` if somebody saved the key again meanwhile, or if the projects changed so often during the last search that Louver does not know. Then search for it again. */
export const KeyDeletionSchema = Schema.Struct({ isGone: Schema.Boolean });

/** When somebody deleted a key everywhere that this version had. */
export const KeyDeletedAtSchema = Schema.NullOr(Schema.Date).annotate({
  description:
    "When an owner deleted a key from this version, for example the key of a person. Rules that only matched this key went with it, and a rule with the key in its id got another id. Everything else is as somebody saved it.",
});

/** Somebody changed a project after the caller looked for the key. Look for it again. */
export class PlacesChanged extends Schema.TaggedError<
  PlacesChanged,
  { readonly brand: unique symbol }
>()("PlacesChanged", {}) {}
