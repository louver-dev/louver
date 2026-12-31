import type { MailFailed } from "@louver/mail/mail-failed";
import type { Mail } from "@louver/mail/mailer";
import { Mailer } from "@louver/mail/mailer";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Queue from "effect/Queue";
import * as Redacted from "effect/Redacted";

/** A mail server that a test controls. It asks the test for the answer to each mail. */
export class MailServer extends Context.Service<MailServer>()(
  "@louver/auth/test/setup/mails/mail-server/MailServer",
  {
    make: Effect.gen(function* () {
      const answers = yield* Queue.unbounded<Effect.Effect<void, MailFailed>>();
      const received = yield* Queue.unbounded<Mail>();

      return {
        received,
        answer: (answer: Effect.Effect<void, MailFailed>) =>
          Queue.offer(answers, answer),
        send: (mail: Mail) =>
          Queue.offer(received, mail).pipe(
            Effect.andThen(Queue.take(answers)),
            Effect.flatten
          ),
      };
    }),
  }
) {
  static readonly layer = Layer.effect(this, this.make);

  /** Sends all mails to the server. */
  static readonly mailer = (settings = "") =>
    MailServer.pipe(
      Effect.map(({ send }) => ({ send, settings: Redacted.make(settings) })),
      Layer.effect(Mailer)
    );
}
