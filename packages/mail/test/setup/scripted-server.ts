import type * as Smtp from "@louver/mail/smtp";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Queue from "effect/Queue";
import * as Ref from "effect/Ref";
import * as Stream from "effect/Stream";
import * as Str from "effect/String";

type Socket = ReturnType<Parameters<typeof Smtp.layer>[0]["connect"]>;

type Bytes = Uint8Array<ArrayBuffer>;

const encoder = new TextEncoder();

const usual = {
  ".": Effect.succeed("250 Queued"),
  AUTH: Effect.succeed("235 Welcome"),
  DATA: Effect.succeed("354 Go ahead"),
  EHLO: Effect.succeed("250-mail.example.com\r\n250 AUTH PLAIN"),
  MAIL: Effect.succeed("250 OK"),
  QUIT: Effect.succeed("221 Bye"),
  RCPT: Effect.succeed("250 OK"),
};

const verbOf = (line: string) => Str.split(" ")(line)[0];

/** A mail server without encryption. `answers` replaces what it says to a command, and `.` is the end of a mail. `commands` has all commands that it got, `content` has the lines of the mails, and `closed` waits until Louver closes the connection. */
export const scriptedServer = Effect.fnUntraced(function* (
  answers: Readonly<Record<string, Effect.Effect<string>>> = {}
) {
  const commands = yield* Queue.unbounded<string>();
  const content = yield* Queue.unbounded<string>();
  const isReading = yield* Ref.make(true);
  const toLouver = new TransformStream<Bytes, Bytes>();
  const toServer = new TransformStream<Bytes, Bytes>();
  const writer = toLouver.writable.getWriter();

  const say = (text: string) =>
    Effect.promise(() => writer.write(encoder.encode(`${text}\r\n`)));

  const answer = Effect.fnUntraced(function* (line: string) {
    const verb = verbOf(line);

    yield* Queue.offer(commands, line);

    yield* Ref.set(isReading, verb !== "DATA");

    const reply = { ...usual, ...answers }[verb] ?? Effect.never;

    yield* reply.pipe(Effect.flatMap(say), Effect.forkScoped);
  });

  const serving = yield* Stream.fromReadableStream({
    evaluate: () => toServer.readable,
    onError: () => "The connection broke",
  }).pipe(
    Stream.decodeText,
    Stream.splitLines,
    Stream.runForEach((line) =>
      isReading.pipe(
        Ref.get,
        Effect.flatMap((reads) =>
          reads || line === "."
            ? answer(line)
            : Effect.asVoid(Queue.offer(content, line))
        )
      )
    ),
    Effect.ignore,
    Effect.forkScoped
  );

  yield* Effect.forkScoped(say("220 mail.example.com"));

  const socket: Socket = {
    close: () => Promise.resolve(),
    opened: Promise.resolve(),
    readable: toLouver.readable,
    startTls: () => socket,
    writable: toServer.writable,
  };

  return {
    commands,
    content,
    closed: Fiber.await(serving),
    connect: () => socket,
  };
});
