import * as DateTime from "effect/DateTime";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";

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

/** The setting `MAX_TOKEN_DAYS`: the number of days after which every personal access token expires. */
export const MaxTokenDaysSchema = Schema.String.check(
  Schema.isPattern(/^[1-9]\d{0,3}$/u, {
    expected: "a whole number from 1 to 9999",
  })
).pipe(Schema.decodeTo(Schema.FiniteFromString));

/** A new token must expire in the future. */
export class ExpiryInPast extends Schema.TaggedError<
  ExpiryInPast,
  { readonly brand: unique symbol }
>()("ExpiryInPast", {}) {}

/** This installation limits the lifetime of tokens. A new token must expire at the time `latest` or before. */
export class ExpiryTooLate extends Schema.TaggedError<
  ExpiryTooLate,
  { readonly brand: unique symbol }
>()("ExpiryTooLate", { latest: Schema.Date }) {}
