import * as Schema from "effect/Schema";

/** The email or the password is wrong, or the link for a new password does not work any more. */
export class Rejected extends Schema.TaggedError<
  Rejected,
  { readonly brand: unique symbol }
>()("Rejected", {}) {}
