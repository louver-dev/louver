import { assert } from "@effect/vitest";
import { NameSchema } from "@louver/contracts/text";
import { Database } from "@louver/db/database";
import { events } from "@louver/server/audit";
import { onEachDatabase } from "@louver/server/test-databases";
import { outcomeOf } from "@louver/server/test-shop";
import { eq } from "drizzle-orm";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as HttpClientRequest from "effect/http/HttpClientRequest";
import * as HttpStatus from "effect/http/HttpStatus";
import * as Redacted from "effect/Redacted";
import * as Str from "effect/String";
import * as Struct from "effect/Struct";

import { AuthTables } from "../../src/auth-tables.ts";
import {
  agree,
  authorize,
  authorizeParameters,
  connect,
  receiveTokens,
  requestTokens,
} from "../setup/assistant.ts";
import {
  Services,
  authenticateWith,
  connectUser,
  outcomeWith,
} from "../setup/connected-user.ts";
import { Owner, join, openBrowser } from "../setup/installation.ts";

const ok = HttpStatus.fromLiteral("Ok");
const badRequest = HttpStatus.fromLiteral("BadRequest");

onEachDatabase(Services, (it) => {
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

  it.effect("a user who changes the password ends all access", () =>
    Effect.gen(function* () {
      const { changePassword, refresh, rpc, token } = yield* connectUser();

      const { secret } = yield* rpc("accessTokens.create", {
        name: NameSchema.make("A script"),
      });

      assert.strictEqual(yield* changePassword(), ok);

      assert.strictEqual(yield* outcomeWith(token), "Unauthorized");

      assert.strictEqual(yield* outcomeWith(secret), "Unauthorized");

      assert.strictEqual((yield* refresh).status, badRequest);
    })
  );

  it.effect("a wrong password changes nothing", () =>
    Effect.gen(function* () {
      const { changePassword, token, user } = yield* connectUser();
      const status = yield* changePassword(Redacted.make("not the password"));

      assert.strictEqual(status, badRequest);

      assert.deepStrictEqual(yield* authenticateWith(token), user);
    })
  );

  it.effect("an assistant without an access token stays in the list", () =>
    Effect.gen(function* () {
      const { assistant, refresh, rpc, token } = yield* connectUser();

      yield* HttpClientRequest.post("/louver/auth/oauth2/revoke").pipe(
        HttpClientRequest.bodyUrlParams({
          client_id: authorizeParameters.client_id,
          token: Redacted.value(token),
        }),
        assistant.execute
      );

      assert.strictEqual(yield* outcomeWith(token), "Unauthorized");

      assert.lengthOf(yield* rpc("assistants.list", undefined), 1);

      assert.strictEqual((yield* refresh).status, ok);
    })
  );

  it.effect("a code from before the disconnect is worth nothing", () =>
    Effect.gen(function* () {
      const { assistant, client, rpc } = yield* connectUser();
      const spare = yield* authorize(client);
      const [connected] = yield* rpc("assistants.list", undefined);

      assert.isDefined(connected);

      yield* rpc("assistants.disconnect", { assistantId: connected.id });

      const { access_token: token } = yield* receiveTokens(assistant, spare);

      assert.strictEqual(yield* outcomeWith(token), "Unauthorized");

      assert.deepStrictEqual(yield* rpc("assistants.list", undefined), []);
    })
  );

  it.effect("a code that is sent again adds nothing to the audit log", () =>
    Effect.gen(function* () {
      const { select, tables } = yield* Database;
      const { auditEvents } = tables;
      const { client: browser, user } = yield* join();
      const { client: assistant } = yield* openBrowser();
      const next = yield* authorize(browser);
      const address = yield* agree(browser, next);

      yield* receiveTokens(assistant, address);

      const { status } = yield* requestTokens(assistant, {
        code: new URL(address).searchParams.get("code") ?? "",
        grant_type: "authorization_code",
      });

      const recorded = yield* select()
        .from(auditEvents)
        .where(eq(auditEvents.actorId, user.id));

      assert.strictEqual(status, badRequest);

      assert.lengthOf(recorded, 1);
    })
  );

  it.effect.each(["a disconnect", "a new password"] as const)(
    "a token that a refresh stores after %s is worth nothing",
    (end) =>
      Effect.gen(function* () {
        const { insert, select } = yield* Database;
        const { oauthAccessTokens } = yield* AuthTables;
        const { changePassword, rpc, token, user } = yield* connectUser("mcp");
        const [connected] = yield* rpc("assistants.list", undefined);

        assert.isDefined(connected);

        const tokens = yield* select()
          .from(oauthAccessTokens)
          .where(eq(oauthAccessTokens.userId, user.id));

        yield* end === "a disconnect"
          ? rpc("assistants.disconnect", { assistantId: connected.id })
          : changePassword();

        yield* insert(oauthAccessTokens).values(
          Arr.map(tokens, Struct.omit(["sessionId"]))
        );

        assert.strictEqual(yield* outcomeWith(token), "Unauthorized");

        assert.deepStrictEqual(yield* rpc("assistants.list", undefined), []);
      })
  );
});
