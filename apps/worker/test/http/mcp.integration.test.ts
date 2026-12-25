import * as NodeHttpClient from "@effect/platform-node/NodeHttpClient";
import { assert, it } from "@effect/vitest";
import {
  agree,
  authorizeParameters,
  receiveTokens,
} from "@louver/auth/test-assistant";
import { EntityKeySchema } from "@louver/contracts/key";
import { NameSchema } from "@louver/contracts/text";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientRequest from "effect/http/HttpClientRequest";
import * as HttpClientResponse from "effect/http/HttpClientResponse";
import * as HttpStatus from "effect/http/HttpStatus";
import * as Option from "effect/Option";
import * as Queue from "effect/Queue";
import * as Redacted from "effect/Redacted";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";

import {
  openBrowser,
  owner,
  password,
  setUpOwner,
  settings,
  startApp,
} from "../setup/app.ts";

const callTool = (
  href: string,
  token: Redacted.Redacted,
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

const listProjects = (href: string, token: Redacted.Redacted) =>
  callTool(href, token, { arguments: {}, name: "list_projects" });

const { APP_URL: appUrl } = settings;

const ResourceMetadata = Schema.Struct({
  authorization_servers: Schema.Tuple([Schema.String]),
  resource: Schema.String,
  scopes_supported: Schema.Array(Schema.String),
});

const ServerMetadata = Schema.Struct({
  authorization_endpoint: Schema.String,
  client_id_metadata_document_supported: Schema.Literal(true),
  issuer: Schema.String,
  token_endpoint: Schema.String,
});

it.layer(NodeHttpClient.layerUndici)((test) => {
  test.effect("an assistant finds the sign-in and acts as the user", () =>
    Effect.gen(function* () {
      const app = yield* startApp();
      const { href } = app;
      const { rpc } = yield* setUpOwner(app);
      const { client: browser, post } = yield* openBrowser(href);

      const assistant = HttpClient.mapRequestInput(
        yield* HttpClient.HttpClient,
        HttpClientRequest.prependUrl(href)
      );

      yield* rpc("projects.create", {
        key: EntityKeySchema.make("shop"),
        name: NameSchema.make("The shop"),
      });

      const read = <S extends Schema.Constraint>(url: string, schema: S) =>
        assistant
          .get(new URL(url).pathname)
          .pipe(Effect.flatMap(HttpClientResponse.schemaBodyJson(schema)));

      const { headers } = yield* assistant.execute(
        listProjects("/", Redacted.make("no token"))
      );

      const [address = ""] =
        /(?<=^Bearer resource_metadata=")[^"]+/u.exec(
          headers["www-authenticate"] ?? ""
        ) ?? [];

      const resource = yield* read(address, ResourceMetadata);

      const [issuer] = resource.authorization_servers;

      const server = yield* read(
        `${appUrl}/.well-known/oauth-authorization-server${new URL(issuer).pathname}`,
        ServerMetadata
      );

      const signIn = yield* browser.get(
        new URL(server.authorization_endpoint).pathname,
        {
          accept: "text/html",
          urlParams: { ...authorizeParameters, resource: resource.resource },
        }
      );

      const [page, query = ""] = Str.split(
        signIn.headers["location"] ?? "",
        "?"
      );

      const consent = yield* post("/louver/auth/sign-in/email", {
        email: owner.email,
        oauth_query: query,
        password: Redacted.value(password),
      }).pipe(
        Effect.flatMap(
          HttpClientResponse.schemaBodyJson(
            Schema.Struct({ url: Schema.String })
          )
        )
      );

      const callback = yield* agree(browser, consent.url);
      const tokens = yield* receiveTokens(assistant, callback);

      const { text } = yield* assistant.execute(
        listProjects("/", tokens.access_token)
      );

      assert.deepStrictEqual(resource, {
        authorization_servers: [`${appUrl}/louver/auth`],
        resource: `${appUrl}/louver/mcp`,
        scopes_supported: ["mcp"],
      });

      assert.strictEqual(server.issuer, issuer);

      assert.strictEqual(page, "/sign-in");

      assert.isTrue(Str.startsWith(consent.url, "/consent?"));

      assert.include(yield* text, '"key":"shop"');
    })
  );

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
        expiresAt: Option.none(),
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

  test.effect("an assistant makes nobody a maintainer who does not exist", () =>
    Effect.gen(function* () {
      const app = yield* startApp();
      const { rpc } = yield* setUpOwner(app);
      const client = yield* HttpClient.HttpClient;

      yield* rpc("projects.create", {
        key: EntityKeySchema.make("shop"),
        name: NameSchema.make("The shop"),
      });

      const { secret } = yield* rpc("accessTokens.create", {
        expiresAt: Option.none(),
        name: NameSchema.make("The assistant"),
      });

      const { text } = yield* client.execute(
        callTool(app.href, secret, {
          arguments: {
            key: "new-checkout",
            maintainerId: "ada",
            project: "shop",
          },
          name: "create_flag",
        })
      );

      assert.include(
        yield* text,
        "maintainerId: No user with this id has a role in the project"
      );
    })
  );
});
