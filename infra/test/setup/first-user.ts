import * as Arr from "effect/Array";
import * as Cause from "effect/Cause";
import * as Command from "effect/cli/Command";
import * as Effect from "effect/Effect";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientRequest from "effect/http/HttpClientRequest";
import * as Layer from "effect/Layer";
import * as Predicate from "effect/Predicate";
import * as Redacted from "effect/Redacted";
import * as Schema from "effect/Schema";
import * as TestConsole from "effect/testing/TestConsole";
import * as TestTerminal from "effect/testing/TestTerminal";

import { setup } from "../../setup.ts";

/** The setup code in a line of the log, if it has one. */
export const setupCodeIn = (line: string) =>
  /(?<=setup code )[\da-f]{32}/u.exec(line)?.[0];

export const owner = {
  email: "owner@example.com",
  name: "First Owner",
};

export const password = Redacted.make("correct horse battery");

/** What a person types, and the address of the server. */
export interface Run {
  readonly answers: readonly string[];
  readonly url: string;
}

const run = <Name extends string, Input, Context, E, R>(
  command: Command.Command<Name, Input, Context, E, R>,
  { answers, url }: Run
) =>
  Effect.andThen(
    TestTerminal.inputText(`${Arr.join(answers, "\n")}\n`),
    Command.runWith(command, { version: "0.0.0" })([url])
  );

const printed = Effect.gen(function* () {
  const lines = [
    ...(yield* TestConsole.logLines),
    ...(yield* TestConsole.errorLines),
  ];

  return Arr.join(
    Arr.filter(lines, (line) => Predicate.isString(line)),
    "\n"
  );
});

const Screen = Layer.merge(TestTerminal.layer(), TestConsole.layer);

/** Runs a command, types the answers, and returns what it prints. */
export const answer = Effect.fnUntraced(
  function* <Name extends string, Input, Context, E, R>(
    command: Command.Command<Name, Input, Context, E, R>,
    options: Run
  ) {
    yield* run(command, options);

    return yield* printed;
  },
  Effect.scoped,
  Effect.provide(Screen)
);

/** Runs a command that fails, types the answers, and returns the error and everything that a person can see, also the text of the error. */
export const failureOf = Effect.fnUntraced(
  function* <Name extends string, Input, Context, E, R>(
    command: Command.Command<Name, Input, Context, E, R>,
    options: Run
  ) {
    const cause = yield* run(command, options).pipe(
      Effect.sandbox,
      Effect.flip
    );

    return {
      failure: Cause.squash(cause),
      output: `${yield* printed}\n${Cause.pretty(cause)}`,
    };
  },
  Effect.scoped,
  Effect.provide(Screen)
);

/** Runs `setup`, types the answers, and returns the access token. */
export const answerSetup = (url: string, answers: readonly string[]) =>
  answer(setup, { answers, url }).pipe(
    Effect.map((output) => /louver_token_[\w-]{43}/u.exec(output)?.[0] ?? "")
  );

const Answer = Schema.Struct({
  result: Schema.Struct({ serverInfo: Schema.Struct({ name: Schema.String }) }),
});

/** Connects an assistant to the installation at `url` and returns the name of its MCP server. */
export const connectAssistant = Effect.fnUntraced(function* (
  url: string,
  token: string
) {
  const client = yield* HttpClient.HttpClient;

  const response = yield* HttpClientRequest.post(`${url}/louver/mcp`).pipe(
    HttpClientRequest.accept("application/json, text/event-stream"),
    HttpClientRequest.bearerToken(token),
    HttpClientRequest.bodyJsonUnsafe({
      id: 1,
      jsonrpc: "2.0",
      method: "initialize",
      params: {
        capabilities: {},
        clientInfo: { name: "test", version: "1" },
        protocolVersion: "2025-11-25",
      },
    }),
    client.execute
  );

  const { result } = yield* Schema.decodeUnknownEffect(Answer)(
    yield* response.json
  );

  return result.serverInfo.name;
});
