import * as Schema from "effect/Schema";
import * as Struct from "effect/Struct";

import { EnvironmentIdSchema, SdkKeyIdSchema } from "#contracts/id.ts";
import { EnvironmentRefSchema } from "#contracts/project/environment.ts";
import { NameSchema } from "#contracts/text/text.ts";

const SdkKeyKindSchema = Schema.Literals(["server", "client"]);

/** A `server` key reads all rules of an environment. Keep it secret. A `client` key is public and reads only the values of flags with `clientSide: true`. */
export type SdkKeyKind = typeof SdkKeyKindSchema.Type;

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

export const AuthenticatedKeySchema = SdkKeySchema.mapFields(
  Struct.pick(["environmentId", "id", "kind"])
);

export class SdkKeyNotFound extends Schema.TaggedError<
  SdkKeyNotFound,
  { readonly brand: unique symbol }
>()("SdkKeyNotFound", { sdkKeyId: SdkKeyIdSchema }) {}
