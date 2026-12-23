import * as Schema from "effect/Schema";

import { NameSchema } from "#contracts/text.ts";
import { UuidSchema } from "#contracts/uuid.ts";

export const AccessTokenIdSchema = UuidSchema.pipe(
  Schema.brand("AccessTokenId")
);

export const AccessTokenSchema = Schema.Struct({
  id: AccessTokenIdSchema,
  name: NameSchema,
  lastCharacters: Schema.String,
  createdAt: Schema.Date,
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
