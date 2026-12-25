import * as Schema from "effect/Schema";

/** The server has an error, or its answer makes no sense. */
export class ServerBroken extends Schema.TaggedError<
  ServerBroken,
  { readonly brand: unique symbol }
>()("ServerBroken", {}) {}
