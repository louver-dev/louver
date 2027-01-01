import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Fn from "effect/Function";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Redacted from "effect/Redacted";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";
import { createTransport } from "nodemailer";

import type { MailFailed } from "#mail/mail-failed.ts";
import { Mailer } from "#mail/mailer.ts";
import type { Mail } from "#mail/mailer.ts";

import { openConnection, serverFailed } from "./connection.ts";
import type { Connect } from "./connection.ts";
import { smtpServerOf } from "./smtp-url.ts";
import type { SmtpServer, SmtpUrlSchema } from "./smtp-url.ts";

const longestConnecting = "30 seconds";
const longestSending = "5 minutes";

const Refusal = Schema.Struct({
  command: Schema.String,
  response: Schema.String,
  responseCode: Schema.Finite,
});

const decodeRefusal = Schema.decodeUnknownOption(Refusal);

const isTimeout = Schema.is(
  Schema.Struct({ code: Schema.Literal("ETIMEDOUT") })
);

const firstRefusal = 500;
const aboutRecipient = /^5\d\d[ -]5\.1\.(?:[1-6]|10)\b/u;
const aboutSettings = /^530|^5\d\d[ -]5\.7\.|authenti|relay/iu;

const withoutAddresses = Fn.flow(
  Str.split(" "),
  Arr.filter((word) => !Str.includes("@")(word)),
  Arr.join(" ")
);

const isFinal = ({ command, response, responseCode }: typeof Refusal.Type) =>
  /^(?:DATA|RCPT TO)$/u.test(command) &&
  responseCode >= firstRefusal &&
  (aboutRecipient.test(response) ||
    !aboutSettings.test(withoutAddresses(response)));

const within =
  (server: SmtpServer, duration: "30 seconds" | "5 minutes") =>
  <A, R>(sending: Effect.Effect<A, MailFailed, R>) =>
    Effect.timeoutOrElse(sending, {
      duration,
      orElse: () =>
        Effect.fail(serverFailed(server, `did not answer in ${duration}.`)),
    });

/** Sends each mail over its own connection to a mail server. Some servers check a mail for minutes before they take it. */
export const layer = (options: {
  readonly connect: Connect;
  readonly from: string;
  readonly url: typeof SmtpUrlSchema.Type;
}) => {
  const { connect, from, url } = options;
  const server = smtpServerOf(url);
  const { host, port, security, signIn } = server;
  const isSecure = security !== "none";

  return Layer.succeed(Mailer, {
    settings: Redacted.make(`${from} ${Redacted.value(url)}`),
    send: Effect.fn("Mailer.send")(
      function* ({ pictures = [], sender, ...mail }: Mail) {
        const connection = yield* openConnection(connect, server).pipe(
          within(server, longestConnecting)
        );

        const transport = createTransport({
          connection,
          forceAuth: Option.isSome(signIn),
          host,
          ignoreTLS: true,
          port,
          secure: isSecure,
          secured: isSecure,
          ...Option.match(signIn, {
            onNone: () => ({}),
            onSome: ({ password, user }) => ({
              auth: { pass: password, user },
            }),
          }),
        });

        yield* Effect.tryPromise({
          catch: (error) =>
            Option.match(decodeRefusal(error), {
              onNone: () =>
                serverFailed(
                  server,
                  isTimeout(error) ? "did not answer." : "broke the connection."
                ),
              onSome: (refusal) =>
                serverFailed(
                  server,
                  `answered ${refusal.responseCode} to ${refusal.command}.`,
                  { answer: refusal.response, isFinal: isFinal(refusal) }
                ),
            }),
          try: () =>
            transport.sendMail({
              ...mail,
              attachments: Arr.map(pictures, ({ fileName, id, png }) => ({
                cid: id,
                content: png,
                contentDisposition: "inline" as const,
                contentType: "image/png",
                encoding: "base64",
                filename: fileName,
              })),
              from: { address: from, name: sender },
              headers: { "Auto-Submitted": "auto-generated" },
            }),
        });
      },
      within(server, longestSending),
      Effect.scoped
    ),
  });
};
