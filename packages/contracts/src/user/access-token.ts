import * as Schema from "effect/Schema";

import { UuidSchema } from "../internal/uuid.ts";
import { NameSchema } from "../text.ts";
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
});

/** The text that a client sends as `Authorization: Bearer <secret>`. It gives the client all rights of the user. */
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
