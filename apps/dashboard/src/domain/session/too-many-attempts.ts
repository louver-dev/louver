import * as Schema from "effect/Schema";

/** The server allows the next sign-in after `seconds`. */
export class TooManyAttempts extends Schema.TaggedError<
  TooManyAttempts,
  { readonly brand: unique symbol }
>()("TooManyAttempts", { seconds: Schema.Natural }) {}
