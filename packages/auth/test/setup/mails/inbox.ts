import { Mails } from "@louver/auth/mails";
import type { Mail } from "@louver/mail/mailer";
import { Mailer } from "@louver/mail/mailer";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Queue from "effect/Queue";
import * as Redacted from "effect/Redacted";
import * as Str from "effect/String";

import { Owner } from "#test/setup/installation.ts";
import { Server } from "#test/setup/node.ts";
import { baseUrl, servicesWith } from "#test/setup/services.ts";

/** An installation whose mails arrive here as soon as Louver sends them. `nextMail` waits for the next one with a subject. */
export class Inbox extends Context.Service<Inbox>()(
  "@louver/auth/test/setup/mails/inbox",
  {
    make: Effect.gen(function* () {
      const alarms = yield* Queue.unbounded<Date>();
      const received = yield* Queue.unbounded<Mail>();

      return {
        alarms,
        received,
        nextMail: (subject: string) =>
          Queue.take(received).pipe(
            Effect.repeat({ until: (mail) => mail.subject === subject })
          ),
      };
    }),
  }
) {
  static readonly #sending = Inbox.pipe(
    Effect.map(({ alarms, received }) =>
      Mails.layer({
        baseUrl,
        wakeAt: (time) => Effect.asVoid(Queue.offer(alarms, time)),
      }).pipe(
        Layer.provide(
          Layer.succeed(Mailer, {
            send: (mail) => Effect.asVoid(Queue.offer(received, mail)),
            settings: Redacted.make(""),
          })
        )
      )
    ),
    Layer.unwrap
  );

  static readonly #alarm = Layer.effectDiscard(
    Effect.gen(function* () {
      const { alarms } = yield* Inbox;
      const { sendDue } = yield* Mails;

      yield* Queue.take(alarms).pipe(
        Effect.andThen(sendDue),
        Effect.forever,
        Effect.forkScoped
      );
    })
  );

  static readonly layer = this.#alarm.pipe(
    Layer.provideMerge(Owner.layer),
    Layer.provideMerge(Server),
    Layer.provideMerge(servicesWith(this.#sending)),
    Layer.provideMerge(Layer.effect(this, this.make))
  );
}

/** The password link in a mail. */
export const linkIn = ({ text }: Mail) => {
  const [href = ""] = /http\S+#\S+/u.exec(text) ?? [];

  return { token: Redacted.make(Str.slice(1)(new URL(href).hash)) };
};
