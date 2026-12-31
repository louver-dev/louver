import { assert } from "@effect/vitest";
import { NameSchema } from "@louver/contracts/text";
import { noLimits } from "@louver/contracts/user/access-limits";
import { Database } from "@louver/db/database";
import { events } from "@louver/server/audit";
import { onEachDatabase } from "@louver/server/test-databases";
import { outcomeOf } from "@louver/server/test-shop";
import { and, eq } from "drizzle-orm";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as HttpClientRequest from "effect/http/HttpClientRequest";
import * as HttpStatus from "effect/http/HttpStatus";
import * as Option from "effect/Option";
import * as Redacted from "effect/Redacted";

import { AuthTables } from "#auth/auth-tables.ts";
import { authorizeParameters, connect } from "#test/setup/assistant.ts";
import {
  Services,
  authenticateWith,
  connectUser,
  outcomeWith,
  refreshWith,
} from "#test/setup/connected-user.ts";
import { Owner, openBrowser } from "#test/setup/installation.ts";

const ok = HttpStatus.fromLiteral("Ok");
const badRequest = HttpStatus.fromLiteral("BadRequest");

const script = {
  expiresAt: Option.none(),
  limits: noLimits,
  name: NameSchema.make("A script"),
};

onEachDatabase(Services, (it) => {
  it.effect("a user sees each connection and ends one of them", () =>
    Effect.gen(function* () {
      const { client: browser, rpc } = yield* connectUser();
      const { client: assistant } = yield* openBrowser();
      const [first] = yield* rpc("assistants.list", undefined);
      const second = yield* connect({ assistant, browser });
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

      const outcomeAfterDisconnect = yield* outcomeWith(second.access_token);
      const refreshed = yield* refreshWith(assistant, second);
      const remaining = yield* rpc("assistants.list", undefined);

      assert.strictEqual(outcomeAfterDisconnect, "Unauthorized");

      assert.strictEqual(refreshed.status, badRequest);

      assert.deepStrictEqual(remaining, [first]);
    })
  );

  it.effect.each(["\u202E", " \u200B", ""])(
    "an assistant with an invisible name has the name of its website (%#)",
    (invisible) =>
      Effect.gen(function* () {
        const db = yield* Database;
        const { oauthClients } = yield* AuthTables;
        const { rpc } = yield* connectUser();

        const rename = (name: string) =>
          db
            .update(oauthClients)
            .set({ name })
            .where(eq(oauthClients.clientId, authorizeParameters.client_id));

        yield* rename(invisible);

        const [connected] = yield* rpc("assistants.list", undefined);

        yield* rename("The assistant");

        assert.strictEqual(connected?.name, "assistant.test");
      })
  );

  it.effect("nobody sees or changes the assistant of another user", () =>
    Effect.gen(function* () {
      const { rpc: askOwner } = yield* Owner;
      const { rpc, token, user } = yield* connectUser();
      const [connected] = yield* rpc("assistants.list", undefined);

      assert.isDefined(connected);

      const seenByOwner = yield* askOwner("assistants.list", undefined);

      const disconnectByOwner = yield* outcomeOf(
        askOwner("assistants.disconnect", { assistantId: connected.id })
      );

      const limitByOwner = yield* outcomeOf(
        askOwner("assistants.limit", {
          assistantId: connected.id,
          limits: noLimits,
        })
      );

      const actor = yield* authenticateWith(token);

      assert.deepStrictEqual(seenByOwner, []);

      assert.strictEqual(disconnectByOwner, "AssistantNotFound");

      assert.strictEqual(limitByOwner, "AssistantNotFound");

      assert.deepStrictEqual(actor, user);
    })
  );

  it.effect.each(["a disconnect", "a new password"] as const)(
    "the audit log has each connection, its new limits and its end after %s",
    (end) =>
      Effect.gen(function* () {
        const db = yield* Database;
        const { auditEvents } = db.tables;
        const { changePassword, rpc, user } = yield* connectUser();
        const [connected] = yield* rpc("assistants.list", undefined);

        assert.isDefined(connected);

        const { id: assistantId } = connected;
        const limits = { projects: "all", readOnly: true } as const;

        yield* rpc("assistants.limit", { assistantId, limits });

        const limited = yield* rpc("assistants.list", undefined);

        yield* end === "a disconnect"
          ? rpc("assistants.disconnect", { assistantId })
          : changePassword();

        const recorded = yield* db
          .select({ event: auditEvents.event })
          .from(auditEvents)
          .where(
            and(
              eq(auditEvents.actorId, user.id),
              eq(auditEvents.subject, "assistant")
            )
          )
          .orderBy(auditEvents.id);

        const assistant = {
          assistantId,
          userId: user.id,
          userName: user.name,
        };

        assert.deepStrictEqual(connected.limits, noLimits);

        assert.deepStrictEqual(limited, [{ ...connected, limits }]);

        assert.deepStrictEqual(
          Arr.map(recorded, ({ event }) => event),
          [
            events["assistant.connected"].make({
              ...assistant,
              limits: noLimits,
            }),
            events["assistant.limited"].make({ ...assistant, limits }),
            events["assistant.disconnected"].make(assistant),
          ]
        );
      })
  );

  it.effect.each(["from the user", "from a link"] as const)(
    "a new password %s ends the access of assistants and scripts",
    (origin) =>
      Effect.gen(function* () {
        const { rpc: askOwner } = yield* Owner;

        const [user, other] = yield* Effect.all(
          [connectUser(), connectUser()],
          {
            concurrency: "unbounded",
          }
        );

        const { secret } = yield* user.rpc("accessTokens.create", script);
        const kept = yield* other.rpc("accessTokens.create", script);

        const link = yield* askOwner("users.createPasswordLink", {
          userId: user.user.id,
        });

        const outcomes = Effect.forEach(
          [user.token, secret, other.token, kept.secret],
          outcomeWith,
          { concurrency: 1 }
        );

        const before = yield* outcomes;

        const status = yield* origin === "from a link"
          ? user.setPassword(link)
          : user.changePassword();

        const after = yield* outcomes;

        assert.deepStrictEqual(
          before,
          Arr.makeBy(4, () => "Success")
        );

        assert.strictEqual(status, ok);

        assert.deepStrictEqual(after, [
          "Unauthorized",
          "Unauthorized",
          "Success",
          "Success",
        ]);

        assert.strictEqual((yield* user.refresh).status, badRequest);
      })
  );

  it.effect("a wrong password changes nothing", () =>
    Effect.gen(function* () {
      const { changePassword, token, user } = yield* connectUser();
      const status = yield* changePassword(Redacted.make("not the password"));
      const actor = yield* authenticateWith(token);

      assert.strictEqual(status, badRequest);

      assert.deepStrictEqual(actor, user);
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

      const outcomeAfterRevocation = yield* outcomeWith(token);
      const connections = yield* rpc("assistants.list", undefined);

      assert.strictEqual(outcomeAfterRevocation, "Unauthorized");

      assert.lengthOf(connections, 1);

      assert.strictEqual((yield* refresh).status, ok);
    })
  );
});
