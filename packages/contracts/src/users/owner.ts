import { Schema } from "effect";

/** An installation always keeps one owner, because only owners can name others. */
export class LastOwner extends Schema.TaggedError<
  LastOwner,
  { readonly brand: unique symbol }
>()("LastOwner", {}) {}

/** The first owner exists, so everybody else needs an invitation. */
export class AlreadySetUp extends Schema.TaggedError<
  AlreadySetUp,
  { readonly brand: unique symbol }
>()("AlreadySetUp", {}) {}
