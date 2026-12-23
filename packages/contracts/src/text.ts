import { Schema } from "effect";

export const isStorable = Schema.makeFilter<string>(
  (text) =>
    (text.isWellFormed() && !text.includes("\0")) ||
    "NUL characters and broken Unicode are not allowed"
);

export const NameSchema = Schema.NonEmptyString.check(isStorable).pipe(
  Schema.brand("Name")
);

export type Name = typeof NameSchema.Type;

export const DescriptionSchema = Schema.String.check(isStorable).pipe(
  Schema.brand("Description")
);

export type Description = typeof DescriptionSchema.Type;
