import * as Schema from "effect/Schema";

/**
 * The server refuses what the user sent, such as a wrong password or a link that does not work any
 * more. For two-factor authentication it can have a `reason`: the sign-in is over and starts again
 * with the password, no code works for a while, or somebody turned two-factor authentication
 * on or off in the meantime.
 */
export class Rejected extends Schema.TaggedError<
  Rejected,
  { readonly brand: unique symbol }
>()("Rejected", {
  reason: Schema.optionalKey(
    Schema.Literals(["changed", "locked", "sign-in-over"])
  ),
}) {}
