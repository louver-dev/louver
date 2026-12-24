import * as DateTime from "effect/DateTime";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";

import { UuidSchema } from "../internal/uuid.ts";
import { NameSchema } from "../text.ts";

export const AccessTokenIdSchema = UuidSchema.pipe(
  Schema.brand("AccessTokenId")
);

const isUtcTime = Schema.makeFilter<string>((text) => {
  const [day] = Str.split(text, "T");
  const time = DateTime.make(text);

  return (
    (Str.endsWith(text, "Z") &&
      Option.exists(time, (utc) =>
        Str.startsWith(DateTime.formatIso(utc), `${day}T`)
      )) ||
    "a time in UTC, such as 2027-03-24T15:00:00Z"
  );
});

/** Without a time, the token never expires. As JSON, it is `null` or a time in UTC, such as `2027-03-24T15:00:00Z`. */
export const ExpirySchema = Schema.String.check(isUtcTime).pipe(
  Schema.decodeTo(Schema.DateFromString),
  Schema.OptionFromNullOr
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

/** A new token must expire in the future. */
export class ExpiryInPast extends Schema.TaggedError<
  ExpiryInPast,
  { readonly brand: unique symbol }
>()("ExpiryInPast", {}) {}

export class AccessTokenNotFound extends Schema.TaggedError<
  AccessTokenNotFound,
  { readonly brand: unique symbol }
>()("AccessTokenNotFound", { accessTokenId: AccessTokenIdSchema }) {}
