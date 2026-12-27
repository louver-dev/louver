import {
  authorizeParameters,
  receiveTokens,
} from "@louver/auth/test-assistant";
import * as Effect from "effect/Effect";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientRequest from "effect/http/HttpClientRequest";
import type * as Redacted from "effect/Redacted";
import * as Schema from "effect/Schema";

const decodeOutcome = Schema.decodeUnknownEffect(
  Schema.Struct({
    result: Schema.Struct({ isError: Schema.optionalKey(Schema.Boolean) }),
  })
);

/** Calls a tool of the Louver at `href`, which ends with a slash. */
export const callTool = (
  href: string,
  token: Redacted.Redacted | string,
  call: { readonly arguments: Schema.JsonObject; readonly name: string }
) =>
  HttpClientRequest.post(`${href}louver/mcp`).pipe(
    HttpClientRequest.accept("application/json, text/event-stream"),
    HttpClientRequest.bearerToken(token),
    HttpClientRequest.setHeaders({
      "mcp-method": "tools/call",
      "mcp-name": call.name,
      "mcp-protocol-version": "2026-07-28",
    }),
    HttpClientRequest.bodyJsonUnsafe({
      id: 1,
      jsonrpc: "2.0",
      method: "tools/call",
      params: {
        _meta: {
          "io.modelcontextprotocol/clientCapabilities": {},
          "io.modelcontextprotocol/clientInfo": { name: "test", version: "1" },
          "io.modelcontextprotocol/protocolVersion": "2026-07-28",
        },
        ...call,
      },
    })
  );

/**
 * An assistant that uses the Louver at `address`, and that a user connects in a real browser. The
 * browser opens `signIn`. After the consent it goes to `callback`, with a code that `receiveToken`
 * exchanges for an access token. `call` returns the status of a call with a token. `createFlag` says
 * whether the user of the token let the assistant create a flag.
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

  const initialize = HttpClientRequest.post("/louver/mcp").pipe(
    HttpClientRequest.accept("application/json, text/event-stream"),
    HttpClientRequest.bodyJsonUnsafe({
      id: 1,
      jsonrpc: "2.0",
      method: "initialize",
      params: {
        capabilities: {},
        clientInfo: { name: "test", version: "1" },
        protocolVersion: "2025-06-18",
      },
    })
  );

  return {
    call: (token: Redacted.Redacted | string) =>
      initialize.pipe(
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
    receiveToken: (landing: string) =>
      Effect.map(
        receiveTokens(client, landing),
        ({ access_token: token }) => token
      ),
    signIn: `${address}/louver/auth/oauth2/authorize?${query.toString()}`,
  };
});
