import * as Schema from "effect/Schema";

export const passwordLength = { maximum: 128, minimum: 15 };

export const PasswordSchema = Schema.Redacted(
  Schema.String.check(
    Schema.isMinLength(passwordLength.minimum),
    Schema.isMaxLength(passwordLength.maximum)
  )
);

/** Lets one user set a password. It works once. */
export const PasswordLinkSchema = Schema.Struct({
  expiresAt: Schema.Date,
  token: Schema.Redacted(Schema.String),
});
