import {
  authorizeParameters,
  receiveTokens,
} from "@louver/auth/test-assistant";
import * as Effect from "effect/Effect";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientRequest from "effect/http/HttpClientRequest";
import type * as Redacted from "effect/Redacted";

/**
 * An assistant that uses the Louver at `address`, and that a user connects in a real browser. The
 * browser opens `signIn`. After the consent it goes to `callback`, with a code that `receiveToken`
 * exchanges for an access token. `call` returns the status of a call with a token.
 */
export const openAssistant = Effect.fnUntraced(function* (address: string) {
  const client = HttpClient.mapRequestInput(
    yield* HttpClient.HttpClient,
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
    callback: authorizeParameters.redirect_uri,
    receiveToken: (landing: string) =>
      Effect.map(
        receiveTokens(client, landing),
        ({ access_token: token }) => token
      ),
    signIn: `${address}/louver/auth/oauth2/authorize?${query.toString()}`,
  };
});
