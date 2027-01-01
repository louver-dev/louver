import { Database } from "@louver/db/database";
import { MailFailed } from "@louver/mail/mail-failed";
import { Mailer } from "@louver/mail/mailer";
import * as Context from "effect/Context";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Hex from "effect/encoding/Hex";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Redacted from "effect/Redacted";
import * as Schedule from "effect/Schedule";
import * as Semaphore from "effect/Semaphore";

import { AuthSecret } from "#auth/auth-secret.ts";
import { AuthTables } from "#auth/auth-tables.ts";
import { PasswordLinks } from "#auth/password-links.ts";

import type { MailUseless, TestMail } from "./mail-writer.ts";
import { mailWriter } from "./mail-writer.ts";
import type { NewMail } from "./waiting-mails.ts";
import { waitingMails } from "./waiting-mails.ts";

const timeForMore = "3 minutes";
const timeForTest = "25 seconds";

/** Sends mails in the background. A mail waits in the database until the mail server took it, or until nobody needs it any more, so a restart loses none. If Louver stops in the middle of sending, the mail can arrive twice. */
export class Mails extends Context.Service<
  Mails,
  {
    /** Whether the installation sends mails. If not, `add` does nothing. */
    readonly isOn: boolean;
    /** Sends a mail after the transaction in which you call it. */
    readonly add: (mail: NewMail) => Effect.Effect<void>;
    /** Sends the mails that are due, and plans the next call. */
    readonly sendDue: Effect.Effect<void>;
    /** Sends a mail that tests the settings, at once and only one time. It fails if the mail server does not take it in 25 seconds, because a browser waits only a little longer. */
    readonly sendTest: (mail: TestMail) => Effect.Effect<void, MailFailed>;
  }
>()("@louver/auth/mails/mails") {
  /** For an installation that sends no mails. */
  static readonly off = Layer.succeed(this, {
    add: () => Effect.void,
    isOn: false,
    sendDue: Effect.void,
    sendTest: () =>
      Effect.fail(
        new MailFailed({
          isFinal: true,
          reason: "This installation has no settings for mails.",
        })
      ),
  });

  static readonly layer = ({
    baseUrl,
    wakeAt,
  }: {
    /** The address of the app in the browser. */
    readonly baseUrl: string;
    /** Plans the next call of `sendDue`. It replaces the plan before. */
    readonly wakeAt: (time: Date) => Effect.Effect<void>;
  }) =>
    Layer.effect(
      this,
      Effect.gen(function* () {
        const db = yield* Database;
        const mailer = yield* Mailer;
        const { sign } = yield* AuthSecret;
        const planning = yield* Semaphore.make(1);
        const { write, writeTest } = yield* mailWriter(baseUrl);

        const signedSettings = yield* sign(
          `mail-settings ${Redacted.value(mailer.settings)}`
        );

        const { hold, nextTime, remove, take, ...waiting } =
          yield* waitingMails(Hex.encode(signedSettings));

        const plan = nextTime.pipe(
          Effect.flatMap(
            Option.match({ onNone: () => Effect.void, onSome: wakeAt })
          ),
          Semaphore.withPermit(planning)
        );

        const send = ({
          id,
          nextTry,
          ...mail
        }: Option.Option.Value<Effect.Success<typeof take>>) => {
          const later = `Louver could not send the mail ${id}. It tries again at ${DateTime.formatIso(nextTry)}.`;

          const failed = ({ isFinal, reason }: MailFailed) =>
            isFinal
              ? Effect.logError(
                  `Louver cannot send the mail ${id}. It tries again only with other mail settings. ${reason}`
                ).pipe(Effect.andThen(hold(id)))
              : Effect.logWarning(`${later} ${reason}`);

          const useless = ({ reason }: MailUseless) =>
            Effect.logWarning(
              `Louver does not send the mail ${id}. ${reason}`
            ).pipe(Effect.andThen(remove(id)));

          return write(mail).pipe(
            Effect.flatMap(mailer.send),
            Effect.andThen(remove(id)),
            Effect.catchTags({ MailFailed: failed, MailUseless: useless }),
            Effect.catchDefect((defect) => Effect.logError(later, defect))
          );
        };

        yield* plan;

        return {
          add: Effect.fn("Mails.add")(function* (mail) {
            yield* waiting.add(mail);

            yield* db.afterCommit(plan);
          }),

          isOn: true,

          sendDue: take.pipe(
            Effect.tap(
              Option.match({ onNone: () => Effect.void, onSome: send })
            ),
            Effect.repeat({
              schedule: Schedule.during(timeForMore),
              while: Option.isSome,
            }),
            Effect.andThen(plan),
            Effect.withSpan("Mails.sendDue")
          ),

          sendTest: Effect.fn("Mails.sendTest")((mail) =>
            writeTest(mail).pipe(
              Effect.flatMap(mailer.send),
              Effect.timeoutOrElse({
                duration: timeForTest,
                orElse: () =>
                  Effect.fail(
                    new MailFailed({
                      isFinal: false,
                      reason: `The mail server did not answer in ${timeForTest}. The mail can still arrive.`,
                    })
                  ),
              })
            )
          ),
        };
      })
    ).pipe(
      Layer.provide(PasswordLinks.layer),
      Layer.provide([AuthTables.layer, SecureRandom.layerWebCrypto])
    );
}
