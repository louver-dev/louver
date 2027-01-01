import { assert, it } from "@effect/vitest";
import { Mailer } from "@louver/mail/mailer";
import type { Mail } from "@louver/mail/mailer";
import * as Smtp from "@louver/mail/smtp";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Fiber from "effect/Fiber";
import * as Queue from "effect/Queue";
import * as Redacted from "effect/Redacted";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";
import * as TestClock from "effect/testing/TestClock";

import { scriptedServer } from "#test/setup/scripted-server.ts";

const mail = {
  html: "Hello",
  sender: "Louver",
  subject: "Hello",
  text: "Hello",
  to: "ada@authentic-relay.com",
};

const plain = "smtp://louver:my-password@mail.example.com?tls=off";

const sendOver = (
  connect: Parameters<typeof Smtp.layer>[0]["connect"],
  url = plain,
  changes: Partial<Mail> = {}
) =>
  Mailer.pipe(
    Effect.flatMap(({ send }) => send({ ...mail, ...changes })),
    Effect.provide(
      Smtp.layer({
        connect,
        from: "louver@example.com",
        url: Redacted.make(url),
      })
    )
  );

it.effect("sends no login and no mail without the encryption", () =>
  Effect.gen(function* () {
    const { commands, connect } = yield* scriptedServer();

    const { isFinal, reason } = yield* Effect.flip(
      sendOver(connect, "smtp://louver:my-password@mail.example.com")
    );

    const received = yield* Queue.clear(commands);

    assert.include(reason, "has no STARTTLS");

    assert.isFalse(isFinal);

    assert.deepStrictEqual(received, ["EHLO louver"]);
  })
);

it.effect("sends no mail if it cannot sign in", () =>
  Effect.gen(function* () {
    const { commands, connect } = yield* scriptedServer({
      AUTH: Effect.succeed("502 Not implemented"),
      EHLO: Effect.succeed("250 mail.example.com"),
    });

    const { reason } = yield* Effect.flip(sendOver(connect));
    const received = yield* Queue.clear(commands);

    assert.include(reason, "answered 502 to AUTH PLAIN");

    assert.isFalse(Arr.some(received, Str.startsWith("MAIL")));
  })
);

it.effect.each([
  { command: "RCPT", answer: "550 5.1.1 <ada@authentic-relay.com>: Unknown" },
  { command: "RCPT", answer: "550 5.1.1 User unknown in relay table" },
  { command: "RCPT", answer: "501 5.1.3 Bad recipient address syntax" },
  { command: "RCPT", answer: "521 5.3.2 Host does not accept mail" },
  { command: ".", answer: "552 5.2.2 Mailbox full" },
  { command: ".", answer: "554 Refused" },
])("does not repeat a mail after $answer to $command", ({ answer, command }) =>
  Effect.gen(function* () {
    const { connect } = yield* scriptedServer({
      [command]: Effect.succeed(answer),
    });

    const failure = yield* Effect.flip(sendOver(connect));

    assert.isTrue(failure.isFinal);

    assert.strictEqual(failure.answer, answer);

    assert.notInclude(failure.reason, "authentic-relay");
  })
);

it.effect.each([
  { command: "AUTH", answer: "535 5.7.8 Wrong password" },
  { command: "MAIL", answer: "550 5.1.8 Unknown sender" },
  { command: "RCPT", answer: "553 5.1.8 Relaying needs another sender" },
  { command: "RCPT", answer: "450 4.2.1 Too many mails" },
  { command: "RCPT", answer: "530 Sign in first" },
  { command: "RCPT", answer: "550 Authentication required" },
  { command: "RCPT", answer: "550 relay not permitted" },
  { command: "RCPT", answer: "554 5.7.1 <ada@example.com>: Access denied" },
  { command: ".", answer: "451 Try again later" },
])("repeats a mail after $answer to $command", ({ answer, command }) =>
  Effect.gen(function* () {
    const { connect } = yield* scriptedServer({
      [command]: Effect.succeed(answer),
    });

    const { isFinal } = yield* Effect.flip(sendOver(connect));

    assert.isFalse(isFinal);
  })
);

it.effect("repeats a mail if the connection does not start", () =>
  Effect.gen(function* () {
    const { isFinal, reason } = yield* Effect.flip(
      sendOver(() => {
        throw new TypeError("Unsupported address");
      })
    );

    assert.include(reason, "mail.example.com:587 cannot be reached");

    assert.isFalse(isFinal);
  })
);

it.effect("waits for a server that checks the mail for minutes", () =>
  Effect.gen(function* () {
    const { commands, connect } = yield* scriptedServer({
      ".": Effect.succeed("250 Queued").pipe(Effect.delay("4 minutes")),
    });

    const sending = yield* Effect.forkChild(sendOver(connect));

    yield* Queue.take(commands).pipe(
      Effect.repeat({ until: (command) => command === "." })
    );

    yield* TestClock.adjust("4 minutes");

    const exit = yield* Fiber.await(sending);

    assert.isTrue(Exit.isSuccess(exit));
  })
);

it.effect("closes the connection to a server that never answers", () =>
  Effect.gen(function* () {
    const { closed, commands, connect } = yield* scriptedServer({
      EHLO: Effect.never,
    });

    const sending = yield* sendOver(connect).pipe(
      Effect.flip,
      Effect.forkChild
    );

    yield* Queue.take(commands);

    yield* TestClock.adjust("5 minutes");

    const { reason } = yield* Fiber.join(sending);

    yield* closed;

    assert.include(reason, "did not answer in 5 minutes");
  })
);

it.effect.prop(
  "no name of an installation changes the head of a mail",
  { name: Schema.NonEmptyString },
  ({ name }) =>
    Effect.gen(function* () {
      const { connect, content } = yield* scriptedServer();

      yield* sendOver(connect, plain, {
        sender: name,
        subject: `Your invitation to ${name}`,
      });

      const lines = yield* Queue.clear(content);
      const head = Arr.takeWhile(lines, Str.isNonEmpty);

      const fields = Arr.filter(head, (line) => !/^\s/u.test(line));

      assert.deepStrictEqual(
        Arr.map(fields, (line) => Str.split(":")(line)[0]),
        [
          "Auto-Submitted",
          "From",
          "To",
          "Subject",
          "Message-ID",
          "Date",
          "MIME-Version",
          "Content-Type",
        ]
      );

      assert.include(Arr.join(head, "\n"), "louver@example.com");
    }).pipe(Effect.scoped)
);
