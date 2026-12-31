import * as Schema from "effect/Schema";

/** The mail did not leave. The `reason` is for the log, so it names no recipient. If `isFinal`, this mail can never arrive, so another attempt only harms the reputation of the sender. */
export class MailFailed extends Schema.TaggedError<
  MailFailed,
  { readonly brand: unique symbol }
>()("MailFailed", { isFinal: Schema.Boolean, reason: Schema.String }) {}
