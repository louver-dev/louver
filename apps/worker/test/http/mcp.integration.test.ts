import * as NodeHttpClient from "@effect/platform-node/NodeHttpClient";
import { assert, it } from "@effect/vitest";
import {
  agree,
  authorizeParameters,
  receiveTokens,
} from "@louver/auth/test-assistant";
import { EntityKeySchema } from "@louver/contracts/key";
import { NameSchema } from "@louver/contracts/text";
import { noLimits } from "@louver/contracts/user/access-limits";
import { EmailSchema } from "@louver/contracts/user/user";
import * as Arr from "effect/Array";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientRequest from "effect/http/HttpClientRequest";
import * as HttpClientResponse from "effect/http/HttpClientResponse";
import * as HttpStatus from "effect/http/HttpStatus";
import * as Layer from "effect/Layer";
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
import { callTool } from "../setup/assistant.ts";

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

const openShop = Effect.gen(function* () {
  const app = yield* startApp();
  const { rpc } = yield* setUpOwner(app);

  const project = yield* rpc("projects.create", {
    key: EntityKeySchema.make("shop"),
    name: NameSchema.make("The shop"),
  });

  return { ...app, project, rpc };
});

class Shop extends Context.Service<Shop, Effect.Success<typeof openShop>>()(
  "@louver/worker/test/http/mcp.integration.test/Shop"
) {
  static readonly layer = Layer.effect(this, openShop).pipe(
    Layer.provideMerge(NodeHttpClient.layerUndici)
  );
}

it.layer(Shop.layer)((test) => {
  test.effect("an assistant finds the sign-in and acts as the user", () =>
    Effect.gen(function* () {
      const { href } = yield* Shop;
      const { client: browser, post } = yield* openBrowser(href);
      const http = yield* HttpClient.HttpClient;

      const assistant = HttpClient.mapRequestInput(
        http,
        HttpClientRequest.prependUrl(href)
      );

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

      const projects = yield* text;

      assert.deepStrictEqual(resource, {
        authorization_servers: [`${appUrl}/louver/auth`],
        resource: `${appUrl}/louver/mcp`,
        scopes_supported: ["mcp"],
      });

      assert.strictEqual(server.issuer, issuer);

      assert.strictEqual(page, "/sign-in");

      assert.isTrue(Str.startsWith(consent.url, "/consent?"));

      assert.include(projects, '"key":"shop"');
    })
  );

  test.effect("an assistant sees the projects of the user of its token", () =>
    Effect.gen(function* () {
      const { href, logs, rpc } = yield* Shop;
      const client = yield* HttpClient.HttpClient;

      const { secret } = yield* rpc("accessTokens.create", {
        expiresAt: Option.none(),
        limits: noLimits,
        name: NameSchema.make("The assistant"),
      });

      const { text } = yield* client.execute(listProjects(href, secret));

      const { status } = yield* client.execute(
        listProjects(href, Redacted.make("another token"))
      );

      const entries = yield* Queue.takeAll(logs);
      const projects = yield* text;

      assert.include(projects, '"key":"shop"');

      assert.include(
        Arr.join(entries, "\n"),
        "The assistant called list_projects: success"
      );

      assert.strictEqual(status, HttpStatus.fromLiteral("Unauthorized"));
    })
  );

  test.effect("an assistant makes nobody a maintainer who does not exist", () =>
    Effect.gen(function* () {
      const { href, rpc } = yield* Shop;
      const client = yield* HttpClient.HttpClient;

      const { secret } = yield* rpc("accessTokens.create", {
        expiresAt: Option.none(),
        limits: noLimits,
        name: NameSchema.make("The assistant"),
      });

      const { text } = yield* client.execute(
        callTool(href, secret, {
          arguments: {
            key: "new-checkout",
            maintainerId: "ada",
            project: "shop",
          },
          name: "create_flag",
        })
      );

      const refusal = yield* text;

      assert.include(
        refusal,
        "maintainerId: No user with this id has a role in the project"
      );
    })
  );

  test.effect("an assistant sees who can see a project", () =>
    Effect.gen(function* () {
      const { href, project, rpc } = yield* Shop;
      const client = yield* HttpClient.HttpClient;

      const { user } = yield* rpc("users.create", {
        email: EmailSchema.make("grace@example.com"),
        name: NameSchema.make("Grace"),
        owner: false,
      });

      yield* rpc("users.create", {
        email: EmailSchema.make("joan@example.com"),
        name: NameSchema.make("Joan"),
        owner: false,
      });

      yield* rpc("members.set", {
        projectId: project.id,
        role: "editor",
        userId: user.id,
      });

      const { secret } = yield* rpc("accessTokens.create", {
        expiresAt: Option.none(),
        limits: noLimits,
        name: NameSchema.make("The assistant"),
      });

      const { text } = yield* client.execute(
        callTool(href, secret, {
          arguments: { project: "shop" },
          name: "list_members",
        })
      );

      const answer = yield* text;

      assert.match(answer, /"role":"owner"/u);

      assert.match(answer, /"name":"Grace","role":"editor"/u);

      assert.notInclude(answer, "Joan");
    })
  );

  test.effect("an assistant that can only read changes nothing", () =>
    Effect.gen(function* () {
      const { href, project, rpc } = yield* Shop;
      const client = yield* HttpClient.HttpClient;

      const { secret } = yield* rpc("accessTokens.create", {
        expiresAt: Option.none(),
        limits: { projects: [project.id], readOnly: true },
        name: NameSchema.make("The assistant"),
      });

      yield* rpc("projects.create", {
        key: EntityKeySchema.make("secret"),
        name: NameSchema.make("Another project"),
      });

      const answerTo = (name: string, input: Schema.JsonObject) =>
        client
          .execute(callTool(href, secret, { name, arguments: input }))
          .pipe(Effect.flatMap(({ text }) => text));

      const projects = yield* answerTo("list_projects", {});

      const flag = yield* answerTo("create_flag", {
        key: "new-search",
        project: "shop",
      });

      const flagsInShop = yield* rpc("flags.list", { projectId: project.id });

      assert.include(projects, '"key":"shop"');

      assert.notInclude(projects, "secret");

      assert.include(flag, String.raw`This needs the role \"editor\"`);

      assert.deepStrictEqual(flagsInShop, []);
    })
  );
});
