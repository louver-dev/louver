import * as NodeHttpClient from "@effect/platform-node/NodeHttpClient";
import { assert, it } from "@effect/vitest";
import { EntityKeySchema } from "@louver/contracts/key";
import { NameSchema } from "@louver/contracts/text";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientRequest from "effect/http/HttpClientRequest";
import * as HttpStatus from "effect/http/HttpStatus";
import * as Queue from "effect/Queue";
import * as Redacted from "effect/Redacted";

import { setUpOwner, startApp } from "../setup/app.ts";

const listProjects = (href: string, token: Redacted.Redacted) =>
  HttpClientRequest.post(`${href}louver/mcp`).pipe(
    HttpClientRequest.accept("application/json, text/event-stream"),
    HttpClientRequest.bearerToken(token),
    HttpClientRequest.setHeaders({
      "mcp-method": "tools/call",
      "mcp-name": "list_projects",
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
        arguments: {},
        name: "list_projects",
      },
    })
  );

it.layer(NodeHttpClient.layerUndici)((test) => {
  test.effect("an assistant sees the projects of the user of its token", () =>
    Effect.gen(function* () {
      const app = yield* startApp();
      const { href, logs } = app;
      const { rpc } = yield* setUpOwner(app);
      const client = yield* HttpClient.HttpClient;

      yield* rpc("projects.create", {
        key: EntityKeySchema.make("shop"),
        name: NameSchema.make("The shop"),
      });

      const { secret } = yield* rpc("accessTokens.create", {
        name: NameSchema.make("The assistant"),
      });

      const { text } = yield* client.execute(listProjects(href, secret));

      const { status } = yield* client.execute(
        listProjects(href, Redacted.make("another token"))
      );

      const entries = yield* Queue.takeAll(logs);

      assert.include(yield* text, '"key":"shop"');

      assert.include(
        Arr.join(entries, "\n"),
        "The assistant called list_projects: success"
      );

      assert.strictEqual(status, HttpStatus.fromLiteral("Unauthorized"));
    })
  );
});
