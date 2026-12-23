import { Schema } from "effect";

import { EnvironmentRefSchema } from "#contracts/environment.ts";
import { EnvironmentIdSchema, SdkKeyIdSchema } from "#contracts/id.ts";
import { NameSchema } from "#contracts/text.ts";

const SdkKeyKindSchema = Schema.Literals(["server", "client"]);

/** A server key reads the whole ruleset. A client key is public and only gets evaluated flags for the client side. */
export type SdkKeyKind = typeof SdkKeyKindSchema.Type;

export const SdkSecretSchema = Schema.Redacted(
  Schema.String.check(
    Schema.isPattern(/^louver_(?:server|client)_[\w-]{43}$/u, {
      expected: "an SDK key of Louver",
    })
  )
);

export type SdkSecret = typeof SdkSecretSchema.Type;

export const SdkKeyRefSchema = Schema.Struct({
  ...EnvironmentRefSchema.fields,
  sdkKeyId: SdkKeyIdSchema,
});

export const SdkKeySchema = Schema.Struct({
  id: SdkKeyIdSchema,
  environmentId: EnvironmentIdSchema,
  kind: SdkKeyKindSchema,
  name: NameSchema,
  lastCharacters: Schema.String,
  createdAt: Schema.Date,
});

export class SdkKeyNotFound extends Schema.TaggedError<
  SdkKeyNotFound,
  { readonly brand: unique symbol }
>()("SdkKeyNotFound", { sdkKeyId: SdkKeyIdSchema }) {}

export class SdkKeyRejected extends Schema.TaggedError<
  SdkKeyRejected,
  { readonly brand: unique symbol }
>()("SdkKeyRejected", {}) {}
