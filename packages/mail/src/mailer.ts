import * as Context from "effect/Context";
import type * as Effect from "effect/Effect";
import type * as Redacted from "effect/Redacted";

import type { MailFailed } from "./mail-failed.ts";

/** A mail that is ready to send. */
export interface Mail {
  readonly html: string;
  readonly subject: string;
  /** What a program shows that cannot show the HTML. */
  readonly text: string;
  readonly to: string;
}

/** The name that people see as the sender. */
export const senderName = "Louver";

/** Sends mails. A mail that failed can still have arrived, for example if the connection broke at the end. */
export class Mailer extends Context.Service<
  Mailer,
  {
    readonly send: (mail: Mail) => Effect.Effect<void, MailFailed>;
    /** Changes with the settings, so that Louver tries failed mails again after somebody corrected them. */
    readonly settings: Redacted.Redacted;
  }
>()("@louver/mail/mailer") {}
