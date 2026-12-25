import * as Schema from "effect/Schema";

/** The server does not answer. */
export class Unreachable extends Schema.TaggedError<
  Unreachable,
  { readonly brand: unique symbol }
>()("Unreachable", {}) {}
