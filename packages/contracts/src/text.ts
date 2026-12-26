import * as Schema from "effect/Schema";
import * as Str from "effect/String";

export const isStorable = Schema.makeFilter<string>(
  (text) =>
    (text.isWellFormed() && !Str.includes(text, "\0")) ||
    "NUL characters and broken Unicode are not allowed"
);

/** A name that Louver has stored. For input, use `NewNameSchema`. */
export const NameSchema = Schema.NonEmptyString.check(isStorable).pipe(
  Schema.brand("Name")
);

export type Name = typeof NameSchema.Type;

/** A description that Louver has stored. For input, use `NewDescriptionSchema`. */
export const DescriptionSchema = Schema.String.check(isStorable).pipe(
  Schema.brand("Description")
);

export type Description = typeof DescriptionSchema.Type;
