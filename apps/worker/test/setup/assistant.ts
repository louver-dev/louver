import {
  allow,
  authorizeParameters,
  receiveTokens,
} from "@louver/auth/test-assistant";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientRequest from "effect/http/HttpClientRequest";
import * as Redacted from "effect/Redacted";
import * as Schema from "effect/Schema";

const decodeOutcome = Schema.decodeUnknownEffect(
  Schema.Struct({
    result: Schema.Struct({
      content: Schema.Array(Schema.Struct({ text: Schema.String })),
      isError: Schema.optionalKey(Schema.Boolean),
    }),
  })
);

const callOfTool = "tools/call";

const post = (href: string, method: string, params: Schema.JsonObject) =>
  HttpClientRequest.post(`${href}louver/mcp`).pipe(
    HttpClientRequest.accept("application/json, text/event-stream"),
    HttpClientRequest.bodyJsonUnsafe({ id: 1, jsonrpc: "2.0", method, params })
  );

const initialize = (href: string, protocolVersion: string) =>
  post(href, "initialize", {
    capabilities: {},
    clientInfo: { name: "test", version: "1" },
    protocolVersion,
  });

/** Calls a tool of the Louver at `href`, which ends with a slash. */
export const callTool = (
  href: string,
  token: Redacted.Redacted | string,
  call: { readonly arguments: Schema.JsonObject; readonly name: string }
) =>
  post(href, callOfTool, {
    _meta: {
      "io.modelcontextprotocol/clientCapabilities": {},
      "io.modelcontextprotocol/clientInfo": { name: "test", version: "1" },
      "io.modelcontextprotocol/protocolVersion": "2026-07-28",
    },
    ...call,
  }).pipe(
    HttpClientRequest.bearerToken(token),
    HttpClientRequest.setHeaders({
      "mcp-method": callOfTool,
      "mcp-name": call.name,
      "mcp-protocol-version": "2026-07-28",
    })
  );

/** Starts a session of the MCP protocol with the Louver at `href`, which ends with a slash. All calls of `createFlag` use this session, and create a flag in the project "shop". It returns "created", or the reason why not. */
export const openSession = Effect.fnUntraced(function* (
  href: string,
  token: Redacted.Redacted
) {
  const client = yield* HttpClient.HttpClient;
  const version = "2025-11-25";

  const { headers } = yield* initialize(href, version).pipe(
    HttpClientRequest.bearerToken(token),
    client.execute
  );

  const id = yield* Effect.fromNullishOr(headers["mcp-session-id"]);

  return {
    createFlag: (key: string) =>
      post(href, callOfTool, {
        arguments: { key, project: "shop" },
        name: "create_flag",
      }).pipe(
        HttpClientRequest.bearerToken(token),
        HttpClientRequest.setHeaders({
          "mcp-protocol-version": version,
          "mcp-session-id": id,
        }),
        client.execute,
        Effect.flatMap(({ json }) => json),
        Effect.flatMap(decodeOutcome),
        Effect.map(({ result: { content, isError } }) =>
          isError === true
            ? Arr.join(
                Arr.map(content, ({ text }) => text),
                "\n"
              )
            : "created"
        )
      ),
  };
});

/**
 * An assistant that uses the Louver at `address`, and that a user connects in a real browser. The
 * browser opens `signIn`. After the consent it goes to `callback`, with a code that `receiveToken`
 * exchanges for an access token. `call` returns the status of a call with a token. `createFlag` says
 * whether the user of the token let the assistant create a flag. `connect` does it all without a
 * real browser, for the user of `browser`, and returns the secrets of the connection.
 */
export const openAssistant = Effect.fnUntraced(function* (address: string) {
  const http = yield* HttpClient.HttpClient;

  const client = HttpClient.mapRequestInput(
    http,
    HttpClientRequest.prependUrl(address)
  );

  const query = new URLSearchParams({
    ...authorizeParameters,
    resource: `${address}/louver/mcp`,
  });

  return {
    call: (token: Redacted.Redacted | string) =>
      initialize("/", "2025-06-18").pipe(
        HttpClientRequest.bearerToken(token),
        client.execute,
        Effect.map(({ status }) => status)
      ),
    createFlag: (
      token: Redacted.Redacted | string,
      flag: { readonly key: string; readonly project: string }
    ) =>
      callTool("/", token, { arguments: flag, name: "create_flag" }).pipe(
        client.execute,
        Effect.flatMap(({ json }) => json),
        Effect.flatMap(decodeOutcome),
        Effect.map(({ result }) => result.isError !== true)
      ),
    callback: authorizeParameters.redirect_uri,
    connect: Effect.fnUntraced(function* (browser: HttpClient.HttpClient) {
      const landing = yield* allow(browser);
      const tokens = yield* receiveTokens(client, landing);
      const refreshToken = yield* Effect.fromNullishOr(tokens.refresh_token);

      return {
        accessToken: Redacted.value(tokens.access_token),
        code: new URL(landing).searchParams.get("code") ?? "",
        refreshToken: Redacted.value(refreshToken),
      };
    }),
    receiveToken: (landing: string) =>
      Effect.map(
        receiveTokens(client, landing),
        ({ access_token: token }) => token
      ),
    signIn: `${address}/louver/auth/oauth2/authorize?${query.toString()}`,
  };
});
