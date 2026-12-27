import * as Schema from "effect/Schema";

/** The password is right, and the user has to enter a code from an authenticator app now. */
export class CodeNeeded extends Schema.TaggedError<
  CodeNeeded,
  { readonly brand: unique symbol }
>()("CodeNeeded", {}) {}
