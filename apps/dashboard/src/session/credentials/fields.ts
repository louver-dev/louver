import * as Schema from "effect/Schema";

import { SecretSchema } from "#dashboard/domain/session/secret.ts";

/** The fields of the form for each step, from top to bottom. */
export const fieldsOf = {
  "app-code": ["code"],
  "backup-code": ["code"],
  forgotten: ["email"],
  password: ["password"],
  setup: ["code", "name", "email", "password"],
  "sign-in": ["email", "password"],
} as const;

/** What the form is for: a new password from a link, the first user, or a sign-in. */
export const PurposeSchema = Schema.Literals(["password", "setup", "sign-in"]);

/** What the form asks for. For a user with an authenticator app, a sign-in has a second step with a code. A user who forgot the password can ask for a link. */
export const StepSchema = Schema.Literals([
  ...PurposeSchema.literals,
  "app-code",
  "backup-code",
  "forgotten",
]);

export type Step = typeof StepSchema.Type;

export const FieldSchema = Schema.Literals(fieldsOf.setup);

/** The content of the form. A field that the step does not have is empty. */
export const CredentialsSchema = Schema.Struct({
  code: SecretSchema,
  email: Schema.String,
  /** Whether this browser needs no code until 30 days without a sign-in. */
  isTrusted: Schema.Boolean,
  name: Schema.String,
  password: SecretSchema,
  step: StepSchema,
});
