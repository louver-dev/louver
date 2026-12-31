import type { SendEmail } from "@cloudflare/workers-types";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Redacted from "effect/Redacted";
import * as Schema from "effect/Schema";

import { MailFailed } from "./mail-failed.ts";
import { Mailer, senderName } from "./mailer.ts";
import type { Mail } from "./mailer.ts";

const decodeError = Schema.decodeUnknownOption(
  Schema.Struct({ code: Schema.String })
);

const isFinal =
  /^E_(?:CONTENT_TOO_LARGE|FIELD_MISSING|HEADER|RECIPIENT_SUPPRESSED|VALIDATION_ERROR)/u;

/** Sends mails with the `send_email` binding of a Cloudflare Worker. */
export const layer = ({
  binding,
  from,
}: {
  readonly binding: SendEmail;
  readonly from: string;
}) =>
  Layer.succeed(Mailer, {
    settings: Redacted.make(from),
    send: Effect.fn("Mailer.send")((mail: Mail) =>
      Effect.tryPromise({
        catch: (error) =>
          Option.match(decodeError(error), {
            onNone: () =>
              new MailFailed({
                isFinal: error instanceof TypeError,
                reason: "Cloudflare did not take the mail.",
              }),
            onSome: ({ code }) =>
              new MailFailed({
                isFinal: isFinal.test(code),
                reason: `Cloudflare answered ${code}.`,
              }),
          }),
        try: () =>
          binding.send({
            ...mail,
            from: { email: from, name: senderName },
            headers: { "Auto-Submitted": "auto-generated" },
          }),
      }).pipe(Effect.asVoid)
    ),
  });
