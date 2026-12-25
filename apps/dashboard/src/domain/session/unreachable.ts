import * as Schema from "effect/Schema";

/** The server does not answer, or its answer makes no sense. */
export class Unreachable extends Schema.TaggedError<
  Unreachable,
  { readonly brand: unique symbol }
>()("Unreachable", {}) {}
