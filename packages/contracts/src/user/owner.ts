import * as Schema from "effect/Schema";

/** Without this user, no owner could sign in. Make another user an owner first. An invited owner counts from the moment they set a password. */
export class LastOwner extends Schema.TaggedError<
  LastOwner,
  { readonly brand: unique symbol }
>()("LastOwner", {}) {}
