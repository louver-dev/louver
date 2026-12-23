import * as Schema from "effect/Schema";

/** The change would remove the last owner. Make another user an owner first. */
export class LastOwner extends Schema.TaggedError<
  LastOwner,
  { readonly brand: unique symbol }
>()("LastOwner", {}) {}
