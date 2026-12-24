import { assert } from "@effect/vitest";
import { AccessTokens } from "@louver/auth/access-tokens";
import { Database } from "@louver/db/database";
import { events } from "@louver/server/audit";
import { Secrets } from "@louver/server/secrets";
import { onEachDatabase } from "@louver/server/test-databases";
import { outcomeOf } from "@louver/server/test-shop";
import { eq } from "drizzle-orm";
import * as Arr from "effect/Array";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Headers from "effect/http/Headers";
import * as HttpStatus from "effect/http/HttpStatus";
import * as Layer from "effect/Layer";
import * as Redacted from "effect/Redacted";
import * as Str from "effect/String";

import { AuthTables } from "../../src/auth-tables.ts";
import { authorize, connect, requestTokens } from "../setup/assistant.ts";
import { Owner, join, openBrowser } from "../setup/installation.ts";
import { InstallationWithOwner } from "../setup/node.ts";

const ok = HttpStatus.fromLiteral("Ok");
const badRequest = HttpStatus.fromLiteral("BadRequest");
const forbidden = HttpStatus.fromLiteral("Forbidden");

const Services = Layer.merge(AccessTokens.layer, AuthTables.layer).pipe(
  Layer.provideMerge(InstallationWithOwner)
);

const noToken = Redacted.make("");

const authenticateWith = Effect.fnUntraced(function* (
  token: Redacted.Redacted
) {
  const { authenticate } = yield* AccessTokens;

  return yield* authenticate(
    Headers.fromInput({ authorization: `Bearer ${Redacted.value(token)}` })
  );
});

const outcomeWith = (token: Redacted.Redacted) =>
  authenticateWith(token).pipe(outcomeOf);

const connectUser = Effect.fnUntraced(function* (scope?: string) {
  const user = yield* join();

  const { client: assistant } = yield* openBrowser({
    origin: "https://assistant.test",
  });

  const tokens = yield* connect({ assistant, browser: user.client }, scope);

  const refresh = requestTokens(assistant, {
    grant_type: "refresh_token",
    refresh_token: Redacted.value(tokens.refresh_token ?? noToken),
  });

  return { ...user, assistant, refresh, token: tokens.access_token };
});

onEachDatabase(Services, (it) => {
  it.effect("an assistant acts as the user who agreed", () =>
    Effect.gen(function* () {
      const { refresh, token, user } = yield* connectUser();

      assert.deepStrictEqual(yield* authenticateWith(token), user);

      assert.strictEqual((yield* refresh).status, ok);
    })
  );

  it.effect("a user sees each connection and ends one of them", () =>
    Effect.gen(function* () {
      const { client: browser, rpc } = yield* connectUser();
      const { client: assistant } = yield* openBrowser();
      const [first] = yield* rpc("assistants.list", undefined);
      const { access_token: second } = yield* connect({ assistant, browser });
      const both = yield* rpc("assistants.list", undefined);

      const added = yield* Arr.findFirst(
        both,
        ({ id }) => id !== first?.id
      ).pipe(Effect.fromOption);

      assert.isDefined(first);

      assert.sameDeepMembers([...both], [first, added]);

      assert.deepInclude(added, {
        name: "The assistant",
        website: "assistant.test",
      });

      yield* rpc("assistants.disconnect", { assistantId: added.id });

      assert.strictEqual(yield* outcomeWith(second), "Unauthorized");

      assert.deepStrictEqual(yield* rpc("assistants.list", undefined), [first]);
    })
  );

  it.effect("a user sees an assistant that connected for one hour only", () =>
    Effect.gen(function* () {
      const { rpc } = yield* connectUser("mcp");

      assert.lengthOf(yield* rpc("assistants.list", undefined), 1);
    })
  );

  it.effect("a disconnected assistant must ask the user again", () =>
    Effect.gen(function* () {
      const { client, refresh, rpc } = yield* connectUser();

      const before = yield* authorize(client);

      const [connected] = yield* rpc("assistants.list", undefined);

      assert.isDefined(connected);

      yield* rpc("assistants.disconnect", { assistantId: connected.id });

      const after = yield* authorize(client);

      assert.isTrue(Str.startsWith(before, "http://127.0.0.1:33418/callback?"));

      assert.isTrue(Str.startsWith(after, "/consent?"));

      assert.strictEqual((yield* refresh).status, badRequest);
    })
  );

  it.effect("nobody sees or disconnects the assistant of another user", () =>
    Effect.gen(function* () {
      const { rpc: askOwner } = yield* Owner;
      const { rpc, token, user } = yield* connectUser();
      const [connected] = yield* rpc("assistants.list", undefined);

      assert.isDefined(connected);

      assert.deepStrictEqual(yield* askOwner("assistants.list", undefined), []);

      assert.strictEqual(
        yield* outcomeOf(
          askOwner("assistants.disconnect", { assistantId: connected.id })
        ),
        "AssistantNotFound"
      );

      assert.deepStrictEqual(yield* authenticateWith(token), user);
    })
  );

  it.effect("the audit log has each connection and its end", () =>
    Effect.gen(function* () {
      const { select, tables } = yield* Database;
      const { auditEvents } = tables;
      const { rpc, user } = yield* connectUser();
      const [connected] = yield* rpc("assistants.list", undefined);

      assert.isDefined(connected);

      const assistant = { assistantId: connected.id, userId: user.id };

      yield* rpc("assistants.disconnect", { assistantId: connected.id });

      const recorded = yield* select({ event: auditEvents.event })
        .from(auditEvents)
        .where(eq(auditEvents.actorId, user.id))
        .orderBy(auditEvents.id);

      assert.deepStrictEqual(recorded, [
        { event: events["assistant.connected"].make(assistant) },
        { event: events["assistant.disconnected"].make(assistant) },
      ]);
    })
  );

  it.effect("a new password disconnects the assistants of the user", () =>
    Effect.gen(function* () {
      const { rpc: askOwner } = yield* Owner;

      const { client, refresh, setPassword, signIn, token, user } =
        yield* connectUser();

      const link = yield* askOwner("users.createPasswordLink", {
        userId: user.id,
      });

      yield* setPassword(link);

      yield* signIn(user.email);

      const next = yield* authorize(client);

      assert.strictEqual(yield* outcomeWith(token), "Unauthorized");

      assert.strictEqual((yield* refresh).status, badRequest);

      assert.isTrue(Str.startsWith(next, "/consent?"));
    })
  );

  it.effect("the assistants of a removed user are out at once", () =>
    Effect.gen(function* () {
      const { rpc: askOwner } = yield* Owner;
      const { refresh, token, user } = yield* connectUser();

      yield* askOwner("users.remove", { userId: user.id });

      assert.strictEqual(yield* outcomeWith(token), "Unauthorized");

      assert.strictEqual((yield* refresh).status, badRequest);
    })
  );

  it.effect("after the user signs out, the assistant needs a new token", () =>
    Effect.gen(function* () {
      const { post, refresh, token } = yield* connectUser();

      yield* post("/sign-out", {});

      assert.strictEqual(yield* outcomeWith(token), "Unauthorized");

      assert.strictEqual((yield* refresh).status, ok);
    })
  );

  it.effect("an old token is worth nothing", () =>
    Effect.gen(function* () {
      const { update } = yield* Database;
      const { oauthAccessTokens } = yield* AuthTables;
      const { token, user } = yield* connectUser();

      yield* update(oauthAccessTokens)
        .set({ expiresAt: yield* DateTime.nowAsDate })
        .where(eq(oauthAccessTokens.userId, user.id));

      assert.strictEqual(yield* outcomeWith(token), "Unauthorized");
    })
  );

  it.effect("an assistant gets no more than the user agrees to", () =>
    Effect.gen(function* () {
      const { token } = yield* connectUser("offline_access");

      assert.strictEqual(yield* outcomeWith(token), "Unauthorized");
    })
  );

  it.effect("another website cannot agree for the user", () =>
    Effect.gen(function* () {
      const evil = yield* openBrowser({ origin: "https://evil.test" });

      assert.strictEqual(
        yield* evil.post("/oauth2/consent", { accept: true }),
        forbidden
      );
    })
  );

  it.effect("the database keeps no usable token", () =>
    Effect.gen(function* () {
      const { select } = yield* Database;
      const { oauthAccessTokens } = yield* AuthTables;
      const { hash } = yield* Secrets;
      const { token, user } = yield* connectUser();

      const rows = yield* select({ stored: oauthAccessTokens.token })
        .from(oauthAccessTokens)
        .where(eq(oauthAccessTokens.userId, user.id));

      assert.deepStrictEqual(rows, [
        { stored: yield* hash(Redacted.value(token)) },
      ]);
    }).pipe(Effect.provide(Secrets.layer))
  );
});
