import { assert, it } from "@effect/vitest";
import * as LouverMcp from "@louver/mcp";
import * as Config from "effect/Config";
import * as Effect from "effect/Effect";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientRequest from "effect/http/HttpClientRequest";
import * as HttpStatus from "effect/http/HttpStatus";
import * as Layer from "effect/Layer";
import * as Redacted from "effect/Redacted";
import * as Str from "effect/String";

import { serve } from "#test/setup/app.ts";
import { post } from "#test/setup/client.ts";

const token = Str.repeat("t", 32);

const withToken = (secret: string) =>
  LouverMcp.layerToken({ token: Config.succeed(Redacted.make(secret)) });

it.live.each([
  { authorization: `Bearer ${token}`, status: "OK" },
  { authorization: `bearer ${token}`, status: "OK" },
  { authorization: `Bearer ${token}x`, status: "Unauthorized" },
  { authorization: token, status: "Unauthorized" },
  { authorization: "", status: "Unauthorized" },
] as const)("the header `$authorization` gets the status $status", (request) =>
  Effect.gen(function* () {
    const client = yield* HttpClient.HttpClient;

    const { status } = yield* post("/louver/mcp", {
      id: 1,
      jsonrpc: "2.0",
      method: "initialize",
      params: {
        capabilities: {},
        clientInfo: { name: "test", version: "1" },
        protocolVersion: "2025-11-25",
      },
    }).pipe(
      HttpClientRequest.setHeader("authorization", request.authorization),
      client.execute
    );

    assert.strictEqual(status, HttpStatus.fromLiteral(request.status));
  }).pipe(Effect.provide(serve(withToken(`${token}\n`))))
);

it.effect.each([
  { reason: "at least 32 characters", secret: "secret" },
  { reason: "a space", secret: `${token} ${token}` },
  { reason: "a space", secret: `${token}\n${token}` },
  { reason: "a space", secret: `${token}€` },
])(
  "a token that no request can use, or that is easy to guess, stops the app: $reason",
  ({ reason, secret }) =>
    Effect.gen(function* () {
      const failure = yield* withToken(secret).pipe(
        serve,
        Layer.build,
        Effect.scoped,
        Effect.flip
      );

      assert.propertyVal(failure, "_tag", "InvalidToken");

      assert.include(String(failure), reason);
    })
);
