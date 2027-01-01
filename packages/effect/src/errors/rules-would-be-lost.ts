import * as Schema from "effect/Schema";

/** `turnOn` or `serve` would delete rules that only `changeFlag` can make, or rules and exceptions for another value. Louver saved nothing. Use `changeFlag` to keep them, or `replace: true` to delete them. `key` is the key of the flag. */
export class RulesWouldBeLost extends Schema.TaggedError<
  RulesWouldBeLost,
  { readonly brand: unique symbol }
>()("RulesWouldBeLost", { key: Schema.String, message: Schema.String }) {}
