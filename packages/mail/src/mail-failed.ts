import * as Schema from "effect/Schema";

/** The mail did not leave. The `reason` is for the log, so it names no recipient. The `answer` is what the mail server wrote, and it can name one. If `isFinal`, this mail can never arrive, so another attempt only harms the reputation of the sender. */
export class MailFailed extends Schema.TaggedError<
  MailFailed,
  { readonly brand: unique symbol }
>()("MailFailed", {
  answer: Schema.optional(Schema.String),
  isFinal: Schema.Boolean,
  reason: Schema.String,
}) {}
