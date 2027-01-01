import * as Schema from "effect/Schema";
import * as SchemaTransformation from "effect/SchemaTransformation";

import { isStorable } from "#contracts/text/text.ts";

export const UserIdSchema = Schema.NonEmptyString.check(isStorable).pipe(
  Schema.brand("UserId")
);

/** The id of a user. If your app has its own users, use the ids from your app. */
export type UserId = typeof UserIdSchema.Type;

const maxEmailLength = 254;

/** An email address. Decoding trims it and changes it to lower case. */
export const EmailSchema = Schema.String.pipe(
  Schema.decode(SchemaTransformation.trim()),
  Schema.decode(SchemaTransformation.toLowerCase()),
  Schema.check(
    Schema.isMaxLength(maxEmailLength),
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
  twoFactorEnabled: Schema.Boolean,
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
