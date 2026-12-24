import * as Schema from "effect/Schema";
import * as Str from "effect/String";

export const isStorable = Schema.makeFilter<string>(
  (text) =>
    (text.isWellFormed() && !Str.includes(text, "\0")) ||
    "NUL characters and broken Unicode are not allowed"
);

/** The name that people see. It cannot be empty. */
export const NameSchema = Schema.NonEmptyString.check(isStorable).pipe(
  Schema.brand("Name")
);

export type Name = typeof NameSchema.Type;

/** A text about a flag or a segment. It can be empty. */
export const DescriptionSchema = Schema.String.check(isStorable).pipe(
  Schema.brand("Description")
);

export type Description = typeof DescriptionSchema.Type;
