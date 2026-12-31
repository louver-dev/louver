import * as Schema from "effect/Schema";

export const passwordLength = { maximum: 128, minimum: 15 };

export const PasswordSchema = Schema.Redacted(
  Schema.String.check(
    Schema.isMinLength(passwordLength.minimum),
    Schema.isMaxLength(passwordLength.maximum)
  )
);

const minSecretLength = 32;

/** Signs the sessions of an installation. */
export const AuthSecretSchema = Schema.Redacted(
  Schema.String.check(Schema.isMinLength(minSecretLength))
);

/** Lets one user set a password. It works once. */
export const PasswordLinkSchema = Schema.Struct({
  expiresAt: Schema.Date,
  token: Schema.Redacted(Schema.String),
});

/** The page of the dashboard where people sign in. */
export const signInPath = "/sign-in";

/** The page of the dashboard where people set a password. The token stands behind `#`, so that browsers do not send it. */
export const setPasswordPath = "/set-password";
