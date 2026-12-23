import { Schema, SchemaTransformation } from "effect";

import { isStorable } from "#contracts/text.ts";

export const UserIdSchema = Schema.NonEmptyString.check(isStorable).pipe(
  Schema.brand("UserId")
);

/** An app with its own users brings their ids, so this can be any text. */
export type UserId = typeof UserIdSchema.Type;

/** Decodes to lower case, so that nobody gets two accounts by typing it differently. */
export const EmailSchema = Schema.String.pipe(
  Schema.decode(SchemaTransformation.trim()),
  Schema.decode(SchemaTransformation.toLowerCase()),
  Schema.check(
    Schema.isMaxLength(254),
    Schema.isPattern(
      /^(?:[a-z0-9_'+-]+\.)*[a-z0-9_'+-]*[a-z0-9_+-]@(?:[a-z0-9][a-z0-9-]*\.)+[a-z]{2,}$/u,
      { expected: "an email address" }
    )
  ),
  Schema.brand("Email")
);

export const UserSchema = Schema.Struct({
  id: UserIdSchema,
  name: Schema.String,
  email: Schema.String,
  owner: Schema.Boolean,
  createdAt: Schema.Date,
});

export class EmailTaken extends Schema.TaggedError<
  EmailTaken,
  { readonly brand: unique symbol }
>()("EmailTaken", {}) {}

export class UserNotFound extends Schema.TaggedError<
  UserNotFound,
  { readonly brand: unique symbol }
>()("UserNotFound", { userId: UserIdSchema }) {}
