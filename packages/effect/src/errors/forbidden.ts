import * as Schema from "effect/Schema";

/** The role of the person is too low. `needs` is the lowest role that may do it. */
export class Forbidden extends Schema.TaggedError<
  Forbidden,
  { readonly brand: unique symbol }
>()("Forbidden", {
  message: Schema.String,
  needs: Schema.Literals(["admin", "editor"]),
}) {}
