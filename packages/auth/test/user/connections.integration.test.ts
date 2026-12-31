import { assert } from "@effect/vitest";
import { Database } from "@louver/db/database";
import { onEachDatabase } from "@louver/server/test-databases";
import { and, eq } from "drizzle-orm";
import * as Arr from "effect/Array";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as HttpClientRequest from "effect/http/HttpClientRequest";
import * as HttpClientResponse from "effect/http/HttpClientResponse";
import * as HttpStatus from "effect/http/HttpStatus";
import * as Redacted from "effect/Redacted";
import * as Str from "effect/String";
import * as Struct from "effect/Struct";

import { AuthTables } from "#auth/auth-tables.ts";
import {
  Redirect,
  agree,
  allow,
  authorize,
  description,
  receiveTokens,
  requestTokens,
} from "#test/setup/assistant.ts";
import {
  Services,
  connectUser,
  outcomeWith,
  refreshWith,
} from "#test/setup/connected-user.ts";
import { join, openBrowser, password } from "#test/setup/installation.ts";

const badRequest = HttpStatus.fromLiteral("BadRequest");

onEachDatabase(Services, (it) => {
  it.effect("a code from before a new password connects nobody", () =>
    Effect.gen(function* () {
      const { changePassword, client: browser, rpc } = yield* join();
      const { client: assistant } = yield* openBrowser();
      const address = yield* allow(browser);

      yield* changePassword();

      const tokens = yield* receiveTokens(assistant, address);
      const { status } = yield* refreshWith(assistant, tokens);
      const outcomeOfLateToken = yield* outcomeWith(tokens.access_token);
      const connections = yield* rpc("assistants.list", undefined);

      assert.strictEqual(outcomeOfLateToken, "Unauthorized");

      assert.strictEqual(status, badRequest);

      assert.deepStrictEqual(connections, []);
    })
  );

  it.effect("a code from before the disconnect never works again", () =>
    Effect.gen(function* () {
      const { assistant, client: browser, rpc, user } = yield* connectUser();
      const db = yield* Database;
      const address = yield* allow(browser);
      const [connected] = yield* rpc("assistants.list", undefined);

      assert.isDefined(connected);

      yield* rpc("assistants.disconnect", { assistantId: connected.id });

      const tokens = yield* receiveTokens(assistant, address);
      const outcomeOfLateToken = yield* outcomeWith(tokens.access_token);

      assert.strictEqual(outcomeOfLateToken, "Unauthorized");

      const recorded = yield* db
        .select()
        .from(db.tables.auditEvents)
        .where(
          and(
            eq(db.tables.auditEvents.actorId, user.id),
            eq(db.tables.auditEvents.subject, "assistant")
          )
        );

      assert.lengthOf(recorded, 2);
    })
  );

  it.effect("a user agrees to each connection of an assistant", () =>
    Effect.gen(function* () {
      const { client } = yield* connectUser();
      const next = yield* authorize(client);

      assert.isTrue(Str.startsWith("/consent?")(next));
    })
  );

  it.effect(
    "a sign-in for an assistant leads to the consent, also after an earlier one",
    () =>
      Effect.gen(function* () {
        const { user } = yield* connectUser();
        const { client } = yield* openBrowser();
        const signInPage = yield* authorize(client);
        const [, query = ""] = Str.split(signInPage, "?");

        const { url } = yield* HttpClientRequest.post(
          "/louver/auth/sign-in/email"
        ).pipe(
          HttpClientRequest.bodyJsonUnsafe({
            email: user.email,
            oauth_query: query,
            password: Redacted.value(password),
          }),
          client.execute,
          Effect.flatMap(HttpClientResponse.schemaBodyJson(Redirect))
        );

        assert.match(signInPage, /^\/sign-in\?/u);

        assert.match(url, /^\/consent\?/u);
      })
  );

  it.effect(
    "an agreement that brings no code counts for no later connection",
    () =>
      Effect.gen(function* () {
        const db = yield* Database;
        const { oauthClients } = yield* AuthTables;
        const { client: browser } = yield* join();
        const page = yield* authorize(browser);
        const isOfAssistant = eq(oauthClients.clientId, description.client_id);

        const [client] = yield* db
          .select({
            redirectUris: oauthClients.redirectUris,
          })
          .from(oauthClients)
          .where(isOfAssistant);

        assert.isDefined(client);

        yield* db
          .update(oauthClients)
          .set({ redirectUris: '["https://assistant.test/other"]' })
          .where(isOfAssistant);

        const address = yield* agree(browser, page);

        yield* db.update(oauthClients).set(client).where(isOfAssistant);

        const nextPage = yield* authorize(browser);

        assert.notInclude(address, "code=");

        assert.isTrue(Str.startsWith("/consent?")(nextPage));
      })
  );

  it.effect("a user agrees only once when their session is old", () =>
    Effect.gen(function* () {
      const db = yield* Database;
      const { sessions } = yield* AuthTables;
      const { client: browser, user } = yield* join();
      const { client: assistant } = yield* openBrowser();
      const page = yield* authorize(browser);
      const isOfUser = eq(sessions.userId, user.id);

      const [session] = yield* db
        .select({ expiresAt: sessions.expiresAt })
        .from(sessions)
        .where(isOfUser);

      assert.isDefined(session);

      yield* db
        .update(sessions)
        .set({
          expiresAt: DateTime.makeUnsafe(session.expiresAt).pipe(
            DateTime.subtract({ days: 2 }),
            DateTime.toDateUtc
          ),
        })
        .where(isOfUser);

      const address = yield* agree(browser, page);
      const tokens = yield* receiveTokens(assistant, address);
      const outcomeForAssistant = yield* outcomeWith(tokens.access_token);

      assert.strictEqual(outcomeForAssistant, "Success");
    })
  );

  it.effect("a user must say what an assistant can do", () =>
    Effect.gen(function* () {
      const { client, post } = yield* join();
      const consentPage = yield* authorize(client);
      const [, query = ""] = Str.split(consentPage, "?");
      const answer = { accept: true, oauth_query: query };

      const statuses = yield* Effect.forEach(
        [
          answer,
          { ...answer, limits: { readOnly: true } },
          { ...answer, limits: { projects: [], readOnly: true } },
        ],
        (body) => post("/oauth2/consent", body),
        { concurrency: 1 }
      );

      assert.deepStrictEqual(statuses, [badRequest, badRequest, badRequest]);
    })
  );

  it.effect("a code that is sent again adds nothing to the audit log", () =>
    Effect.gen(function* () {
      const db = yield* Database;
      const { auditEvents } = db.tables;
      const { client: browser, user } = yield* join();
      const { client: assistant } = yield* openBrowser();
      const address = yield* allow(browser);

      yield* receiveTokens(assistant, address);

      const { status } = yield* requestTokens(assistant, {
        code: new URL(address).searchParams.get("code") ?? "",
        grant_type: "authorization_code",
      });

      const recorded = yield* db
        .select()
        .from(auditEvents)
        .where(
          and(
            eq(auditEvents.actorId, user.id),
            eq(auditEvents.subject, "assistant")
          )
        );

      assert.strictEqual(status, badRequest);

      assert.lengthOf(recorded, 1);
    })
  );

  it.effect.each(["a disconnect", "a new password"] as const)(
    "a token that a refresh stores after %s is worth nothing",
    (end) =>
      Effect.gen(function* () {
        const db = yield* Database;
        const { oauthAccessTokens } = yield* AuthTables;

        const { changePassword, rpc, token, user } = yield* connectUser({
          scope: "mcp",
        });

        const [connected] = yield* rpc("assistants.list", undefined);

        assert.isDefined(connected);

        const tokens = yield* db
          .select()
          .from(oauthAccessTokens)
          .where(eq(oauthAccessTokens.userId, user.id));

        yield* end === "a disconnect"
          ? rpc("assistants.disconnect", { assistantId: connected.id })
          : changePassword();

        yield* db
          .insert(oauthAccessTokens)
          .values(Arr.map(tokens, Struct.omit(["sessionId"])));

        const outcomeOfLateToken = yield* outcomeWith(token);
        const connections = yield* rpc("assistants.list", undefined);

        assert.strictEqual(outcomeOfLateToken, "Unauthorized");

        assert.deepStrictEqual(connections, []);
      })
  );
});
