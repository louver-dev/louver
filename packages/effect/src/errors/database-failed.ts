import * as Schema from "effect/Schema";

/** Your `load` or `save` failed, did not answer for 30 seconds, or returned something that it must not return. The change may be stored already if it was `save`. `message` says what happened. `cause` is the error of your function if it has one. */
export class DatabaseFailed extends Schema.TaggedError<
  DatabaseFailed,
  { readonly brand: unique symbol }
>()("DatabaseFailed", {
  cause: Schema.optionalKey(Schema.Defect()),
  message: Schema.String,
}) {}
