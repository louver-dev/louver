import * as Schema from "effect/Schema";

/**
 * The server refuses what the user sent, such as a wrong password or a link that does not work any
 * more. For a code from an authenticator app it can have a `reason`: the sign-in took too long and
 * starts again with the password, or no code works for a while.
 */
export class Rejected extends Schema.TaggedError<
  Rejected,
  { readonly brand: unique symbol }
>()("Rejected", {
  reason: Schema.optionalKey(Schema.Literals(["locked", "sign-in-over"])),
}) {}
