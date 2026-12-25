import * as Schema from "effect/Schema";

/** The server refuses what the user sent, such as a wrong password or a link that does not work any more. */
export class Rejected extends Schema.TaggedError<
  Rejected,
  { readonly brand: unique symbol }
>()("Rejected", {}) {}
