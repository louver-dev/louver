import * as Schema from "effect/Schema";

/** The mail server did not take a mail. The `reason` is for the owner who tests the mails. It names the server and its answer. */
export class MailNotSent extends Schema.TaggedError<
  MailNotSent,
  { readonly brand: unique symbol }
>()("MailNotSent", { reason: Schema.String }) {}
