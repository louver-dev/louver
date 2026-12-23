import { Schema } from "effect";

export const passwordLength = { maximum: 128, minimum: 15 };

export const PasswordSchema = Schema.Redacted(
  Schema.String.check(
    Schema.isMinLength(passwordLength.minimum),
    Schema.isMaxLength(passwordLength.maximum)
  )
);

/** Lets its holder set the password of one user, once. */
export const PasswordLinkSchema = Schema.Struct({
  expiresAt: Schema.Date,
  token: Schema.Redacted(Schema.String),
});
