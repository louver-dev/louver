import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Fn from "effect/Function";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientRequest from "effect/http/HttpClientRequest";
import * as Schema from "effect/Schema";

import type { User } from "./app.ts";

const latest = "2026-07-28";

const decodeAnswer = Schema.decodeUnknownEffect(
  Schema.Struct({ result: Schema.Record(Schema.String, Schema.Unknown) })
);

const decodeOutcome = Schema.decodeUnknownEffect(
  Schema.Struct({
    content: Schema.Array(Schema.Struct({ text: Schema.String })),
    isError: Schema.optionalKey(Schema.Boolean),
    structuredContent: Schema.optionalKey(Schema.Unknown),
  })
);

const decodeTools = Schema.decodeUnknownEffect(
  Schema.Struct({ tools: Schema.Array(Schema.Struct({ name: Schema.String })) })
);

const decodeVersions = Schema.decodeUnknownEffect(
  Schema.Struct({
    result: Schema.Struct({
      environments: Schema.Tuple([Schema.Struct({ version: Schema.String })]),
      version: Schema.String,
    }),
  })
);

/** Sends a message of the MCP protocol as JSON over HTTP. */
export const post = (path: string, message: Schema.Json) =>
  HttpClientRequest.post(path).pipe(
    HttpClientRequest.accept("application/json, text/event-stream"),
    HttpClientRequest.bodyJsonUnsafe(message)
  );

/** Connects as a user, like an AI assistant does. */
export const connect = Effect.fnUntraced(function* (
  user: User,
  {
    path = "/louver/mcp",
    version = latest,
  }: { readonly path?: string; readonly version?: string } = {}
) {
  const client = yield* HttpClient.HttpClient;
  const hasSessions = version !== latest;

  const metadata = hasSessions
    ? {}
    : {
        _meta: {
          "io.modelcontextprotocol/clientCapabilities": {},
          "io.modelcontextprotocol/clientInfo": { name: "test", version: "1" },
          "io.modelcontextprotocol/protocolVersion": version,
        },
      };

  const send = (
    method: string,
    params: Readonly<Record<string, Schema.Json>>,
    headers: Readonly<Record<string, string>> = {}
  ) =>
    post(path, {
      method,
      id: 1,
      jsonrpc: "2.0",
      params: { ...params, ...metadata },
    }).pipe(
      HttpClientRequest.bearerToken(user),
      HttpClientRequest.setHeaders({
        "mcp-method": method,
        "mcp-protocol-version": version,
        ...headers,
      }),
      client.execute
    );

  const initialize = send("initialize", {
    capabilities: {},
    clientInfo: { name: "test", version: "1" },
    protocolVersion: version,
  }).pipe(
    Effect.flatMap(({ headers }) =>
      Effect.fromNullishOr(headers["mcp-session-id"])
    ),
    Effect.map((id) => ({ "mcp-session-id": id }))
  );

  const session = hasSessions ? yield* initialize : {};

  const request = Effect.fnUntraced(function* (
    method: string,
    params: Readonly<Record<string, Schema.Json>>,
    headers: Readonly<Record<string, string>> = {}
  ) {
    const response = yield* send(method, params, { ...session, ...headers });
    const body = yield* response.json;
    const { result } = yield* decodeAnswer(body);

    return result;
  });

  const call = Effect.fnUntraced(function* (
    name: string,
    input: Readonly<Record<string, Schema.Json>> = {}
  ) {
    const toolOutput = yield* request(
      "tools/call",
      { arguments: input, name },
      { "mcp-name": name }
    );

    const outcome = yield* decodeOutcome(toolOutput);

    return outcome.isError === true
      ? {
          refused: Fn.pipe(
            outcome.content,
            Arr.map(({ text }) => text),
            Arr.join("\n")
          ),
        }
      : { result: outcome.structuredContent };
  });

  return {
    call,
    versionsOf: (flag: { readonly flag: string; readonly project: string }) =>
      call("get_flag", flag).pipe(
        Effect.flatMap(decodeVersions),
        Effect.map(({ result }) => ({
          config: result.environments[0].version,
          flag: result.version,
        }))
      ),
    toolNames: request("tools/list", {}).pipe(
      Effect.flatMap(decodeTools),
      Effect.map(({ tools }) => Arr.map(tools, ({ name }) => name))
    ),
  };
});
