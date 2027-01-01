import * as Context from "effect/Context";
import type * as Effect from "effect/Effect";
import type * as Redacted from "effect/Redacted";

import type { MailFailed } from "./mail-failed.ts";

/** A picture that is a part of the mail, so no program has to load it from a server. */
export interface MailPicture {
  readonly fileName: string;
  /** The HTML shows the picture at the address `cid:` and the `id`. */
  readonly id: string;
  /** The PNG in Base64. */
  readonly png: string;
}

/** A mail that is ready to send. */
export interface Mail {
  readonly html: string;
  /** The pictures in the HTML. */
  readonly pictures?: readonly MailPicture[];
  /** The name that people see as the sender. */
  readonly sender: string;
  readonly subject: string;
  /** What a program shows that cannot show the HTML. */
  readonly text: string;
  readonly to: string;
}

/** Sends mails. A mail that failed can still have arrived, for example if the connection broke at the end. */
export class Mailer extends Context.Service<
  Mailer,
  {
    readonly send: (mail: Mail) => Effect.Effect<void, MailFailed>;
    /** Changes with the settings, so that Louver tries failed mails again after somebody corrected them. */
    readonly settings: Redacted.Redacted;
  }
>()("@louver/mail/mailer") {}
