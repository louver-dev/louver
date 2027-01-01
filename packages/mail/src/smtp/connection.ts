import { Duplex } from "node:stream";

import * as Effect from "effect/Effect";
import * as Fn from "effect/Function";
import * as Stream from "effect/Stream";
import type { SMTPTransportOptions } from "nodemailer";

import { MailFailed } from "#mail/mail-failed.ts";

import type { SmtpServer } from "./smtp-url.ts";

type NodeSocket = NonNullable<SMTPTransportOptions["connection"]>;

/** A connection of a Worker. */
export interface Socket {
  readonly close: () => Promise<void>;
  readonly opened: Promise<unknown>;
  readonly readable: ReadableStream<Uint8Array<ArrayBuffer>>;
  readonly startTls: () => Socket;
  readonly writable: WritableStream<Uint8Array<ArrayBuffer>>;
}

/** Opens a connection, like `connect` of `cloudflare:sockets`. */
export type Connect = (
  address: { readonly hostname: string; readonly port: number },
  options: { readonly allowHalfOpen: boolean; readonly secureTransport: string }
) => Socket;

const encoder = new TextEncoder();

/** A failure that passes, or that the owner can correct in the settings. */
export const serverFailed = (
  { host, port }: SmtpServer,
  what: string,
  {
    answer,
    isFinal = false,
  }: Partial<Pick<MailFailed, "answer" | "isFinal">> = {}
) =>
  new MailFailed({
    answer,
    isFinal,
    reason: `The mail server ${host}:${port} ${what}`,
  });

const secureTransports = { none: "off", starttls: "starttls", tls: "on" };

const openSocket = Effect.fnUntraced(function* (
  open: () => Socket,
  failure: MailFailed
) {
  const socket = yield* Effect.acquireRelease(
    Effect.try({ catch: () => failure, try: open }),
    (opened) =>
      Effect.promise(() => opened.close()).pipe(
        Effect.ignoreCause,
        Effect.forkDetach
      )
  );

  yield* Effect.tryPromise({ catch: () => failure, try: () => socket.opened });

  return socket;
});

const endOfAnswer = /(?:^|\n)(?<status>\d{3})(?: [^\n]*)?\r\n$/u;

const startTls = Effect.fnUntraced(function* (
  socket: Socket,
  server: SmtpServer
) {
  const decoder = new TextDecoder();
  const reader = socket.readable.getReader();
  const writer = socket.writable.getWriter();
  const broken = () => serverFailed(server, "broke the connection.");

  const readAnswer = Effect.gen(function* () {
    let answer = "";

    while (!endOfAnswer.test(answer)) {
      const { value } = yield* Effect.tryPromise({
        catch: broken,
        try: () => reader.read(),
      });

      answer += decoder.decode(value ?? (yield* broken()), { stream: true });
    }

    return answer;
  });

  const expect = Effect.fnUntraced(function* (status: string, step: string) {
    const answer = yield* readAnswer;
    const answered = endOfAnswer.exec(answer)?.groups?.["status"];

    return answered === status
      ? answer
      : yield* serverFailed(server, `answered ${answered} to ${step}.`);
  });

  const ask = (status: string, command: string) =>
    Effect.tryPromise({
      catch: broken,
      try: () => writer.write(encoder.encode(`${command}\r\n`)),
    }).pipe(Effect.andThen(expect(status, command)));

  yield* expect("220", "the connection");

  const abilities = yield* ask("250", "EHLO louver");

  if (!/^250[ -]STARTTLS\r$/imu.test(abilities)) {
    return yield* serverFailed(
      server,
      "has no STARTTLS. If it encrypts from the start, use smtps://."
    );
  }

  yield* ask("220", "STARTTLS");

  reader.releaseLock();

  writer.releaseLock();

  return yield* openSocket(
    () => socket.startTls(),
    serverFailed(
      server,
      "cannot encrypt the connection. Check that its certificate is valid for the host."
    )
  );
});

const greeted = (socket: Socket, server: SmtpServer) => ({
  readable: Stream.toReadableStream(
    Stream.concat(
      Stream.succeed(encoder.encode("220 ready\r\n")),
      Stream.fromReadableStream({
        evaluate: () => socket.readable,
        onError: () => serverFailed(server, "broke the connection."),
      })
    )
  ),
  writable: socket.writable,
});

const asNodeSocket = (streams: Pick<Socket, "readable" | "writable">) => {
  // SAFETY: Both types describe the web streams of the same runtime.
  const pair = Fn.cast<typeof streams, Parameters<typeof Duplex.fromWeb>[0]>(
    streams
  );

  const open = Effect.sync(() =>
    Object.assign(Duplex.fromWeb(pair), {
      setKeepAlive: Fn.constVoid,
      setTimeout: Fn.constVoid,
    })
  );

  return Effect.acquireRelease(open, (socket) =>
    Effect.sync(() => {
      socket.end();
    })
  ).pipe(
    // SAFETY: Nodemailer uses the socket as a stream, and calls no other method than these two.
    Effect.map(Fn.cast<Effect.Success<typeof open>, NodeSocket>)
  );
};

/** Opens the connection for Nodemailer. A Worker closes a connection only after somebody ended its stream. It does STARTTLS itself, because Nodemailer uses `node:tls` for it, which cannot take over the socket of a Worker. The server has said its greeting by then, so Nodemailer gets another one. */
export const openConnection = Effect.fnUntraced(function* (
  connect: Connect,
  server: SmtpServer
) {
  const { host, port, security } = server;

  const socket = yield* openSocket(
    () =>
      connect(
        { hostname: host, port },
        { allowHalfOpen: false, secureTransport: secureTransports[security] }
      ),
    serverFailed(
      server,
      "cannot be reached. Check the host, the port, and that its certificate is valid for the host."
    )
  );

  if (security !== "starttls") {
    return yield* asNodeSocket(socket);
  }

  const secure = yield* startTls(socket, server);

  return yield* asNodeSocket(greeted(secure, server));
});
