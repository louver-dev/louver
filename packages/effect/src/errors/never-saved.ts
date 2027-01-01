import * as Schema from "effect/Schema";

/** `save` returned `false` again and again. The message names the likely reasons. */
export class NeverSaved extends Schema.TaggedError<
  NeverSaved,
  { readonly brand: unique symbol }
>()("NeverSaved", { message: Schema.String }) {}
