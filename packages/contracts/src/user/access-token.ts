import * as Schema from "effect/Schema";

import { UuidSchema } from "#contracts/internal/uuid.ts";
import { NameSchema } from "#contracts/text/text.ts";

import { AccessLimitsSchema } from "./access-limits.ts";
import { ExpirySchema } from "./token-expiry.ts";

export const AccessTokenIdSchema = UuidSchema.pipe(
  Schema.brand("AccessTokenId")
);

export const AccessTokenSchema = Schema.Struct({
  id: AccessTokenIdSchema,
  name: NameSchema,
  lastCharacters: Schema.String,
  createdAt: Schema.Date,
  expiresAt: ExpirySchema,
  limits: AccessLimitsSchema,
});

/** The text that a client sends as `Authorization: Bearer <secret>`. It gives the client the rights of the user, within the limits of the token. */
export const AccessTokenSecretSchema = Schema.Redacted(
  Schema.String.check(
    Schema.isPattern(/^louver_token_[\w-]{43}$/u, {
      expected: "an access token of Louver",
    })
  )
);

export class AccessTokenNotFound extends Schema.TaggedError<
  AccessTokenNotFound,
  { readonly brand: unique symbol }
>()("AccessTokenNotFound", { accessTokenId: AccessTokenIdSchema }) {}
