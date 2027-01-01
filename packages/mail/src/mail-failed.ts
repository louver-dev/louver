import * as Schema from "effect/Schema";

/** The mail server did not confirm that it took the mail. The mail can still arrive, for example if only the answer came too late. The `reason` is for the log, so it names no recipient. The `answer` is what the mail server wrote, and it can name one. If `isFinal`, do not try this mail again with the same settings, because that can harm the reputation of the sender. */
export class MailFailed extends Schema.TaggedError<
  MailFailed,
  { readonly brand: unique symbol }
>()("MailFailed", {
  answer: Schema.optional(Schema.String),
  isFinal: Schema.Boolean,
  reason: Schema.String,
}) {}
