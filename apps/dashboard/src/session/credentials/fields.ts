import * as Schema from "effect/Schema";

import { SecretSchema } from "../../domain/session/secret.ts";

/** The fields of the form for each purpose, from top to bottom. */
export const fieldsOf = {
  password: ["password"],
  setup: ["code", "name", "email", "password"],
  "sign-in": ["email", "password"],
} as const;

/** What the form is for: a new password from a link, the first user, or a sign-in. */
export const PurposeSchema = Schema.Literals(["password", "setup", "sign-in"]);

export const FieldSchema = Schema.Literals(fieldsOf.setup);

export type Field = typeof FieldSchema.Type;

/** The content of the form. A field that the purpose does not have is empty. */
export const CredentialsSchema = Schema.Struct({
  code: SecretSchema,
  email: Schema.String,
  name: Schema.String,
  password: SecretSchema,
  purpose: PurposeSchema,
});
