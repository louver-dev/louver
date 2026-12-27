import { assert } from "@effect/vitest";
import { NameSchema } from "@louver/contracts/text";
import { noLimits } from "@louver/contracts/user/access-limits";
import { Database } from "@louver/db/database";
import { events } from "@louver/server/audit";
import { onEachDatabase } from "@louver/server/test-databases";
import { outcomeOf } from "@louver/server/test-shop";
import { eq } from "drizzle-orm";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as HttpClientRequest from "effect/http/HttpClientRequest";
import * as HttpStatus from "effect/http/HttpStatus";
import * as Option from "effect/Option";
import * as Redacted from "effect/Redacted";

import { AuthTables } from "../../src/auth-tables.ts";
import { authorizeParameters, connect } from "../setup/assistant.ts";
import {
  Services,
  authenticateWith,
  connectUser,
  outcomeWith,
} from "../setup/connected-user.ts";
import { Owner, openBrowser } from "../setup/installation.ts";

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

      const outcomeAfterDisconnect = yield* outcomeWith(second);
      const remaining = yield* rpc("assistants.list", undefined);

      assert.strictEqual(outcomeAfterDisconnect, "Unauthorized");

      assert.deepStrictEqual(remaining, [first]);
    })
  );

  it.effect.each(["\u202E", " \u200B", ""])(
    "an assistant with an invisible name has the name of its website (%#)",
    (invisible) =>
      Effect.gen(function* () {
        const { update } = yield* Database;
        const { oauthClients } = yield* AuthTables;
        const { rpc } = yield* connectUser();
        const rename = (name: string) => update(oauthClients).set({ name });

        yield* rename(invisible);

        const [connected] = yield* rpc("assistants.list", undefined);

        yield* rename("The assistant");

        assert.strictEqual(connected?.name, "assistant.test");
      })
  );

  it.effect("a user sees an assistant that connected for one hour only", () =>
    Effect.gen(function* () {
      const { rpc } = yield* connectUser({ scope: "mcp" });
      const connections = yield* rpc("assistants.list", undefined);

      assert.lengthOf(connections, 1);
    })
  );

  it.effect("a disconnected assistant gets no new token", () =>
    Effect.gen(function* () {
      const { refresh, rpc } = yield* connectUser();
      const [connected] = yield* rpc("assistants.list", undefined);

      assert.isDefined(connected);

      yield* rpc("assistants.disconnect", { assistantId: connected.id });

      assert.strictEqual((yield* refresh).status, badRequest);
    })
  );

  it.effect("a user changes what an assistant can do", () =>
    Effect.gen(function* () {
      const { select, tables } = yield* Database;
      const { auditEvents } = tables;
      const { rpc, user } = yield* connectUser();
      const [connected] = yield* rpc("assistants.list", undefined);

      assert.isDefined(connected);

      const change = {
        assistantId: connected.id,
        limits: { projects: "all", readOnly: true },
      } as const;

      yield* rpc("assistants.limit", change);

      const [changed] = yield* rpc("assistants.list", undefined);

      const recorded = yield* select({ event: auditEvents.event })
        .from(auditEvents)
        .where(eq(auditEvents.actorId, user.id))
        .orderBy(auditEvents.id);

      assert.deepStrictEqual(connected.limits, noLimits);

      assert.deepStrictEqual(changed?.limits, change.limits);

      assert.deepStrictEqual(
        recorded.at(-1)?.event,
        events["assistant.limited"].make({
          ...change,
          userId: user.id,
          userName: user.name,
        })
      );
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
    "the audit log has each connection and its end after %s",
    (end) =>
      Effect.gen(function* () {
        const { select, tables } = yield* Database;
        const { auditEvents } = tables;
        const { changePassword, rpc, user } = yield* connectUser();
        const [connected] = yield* rpc("assistants.list", undefined);

        assert.isDefined(connected);

        const assistant = {
          assistantId: connected.id,
          userId: user.id,
          userName: user.name,
        };

        yield* end === "a disconnect"
          ? rpc("assistants.disconnect", { assistantId: connected.id })
          : changePassword();

        const recorded = yield* select({ event: auditEvents.event })
          .from(auditEvents)
          .where(eq(auditEvents.actorId, user.id))
          .orderBy(auditEvents.id);

        assert.deepStrictEqual(recorded, [
          {
            event: events["assistant.connected"].make({
              ...assistant,
              limits: noLimits,
            }),
          },
          { event: events["assistant.disconnected"].make(assistant) },
        ]);
      })
  );

  it.effect("a new password disconnects the assistants of the user", () =>
    Effect.gen(function* () {
      const { rpc: askOwner } = yield* Owner;

      const { refresh, setPassword, token, user } = yield* connectUser();

      const link = yield* askOwner("users.createPasswordLink", {
        userId: user.id,
      });

      yield* setPassword(link);

      const outcomeAfterReset = yield* outcomeWith(token);

      assert.strictEqual(outcomeAfterReset, "Unauthorized");

      assert.strictEqual((yield* refresh).status, badRequest);
    })
  );

  it.effect("a user who changes the password ends all access", () =>
    Effect.gen(function* () {
      const { changePassword, refresh, rpc, token } = yield* connectUser();

      const { secret } = yield* rpc("accessTokens.create", {
        expiresAt: Option.none(),
        limits: noLimits,
        name: NameSchema.make("A script"),
      });

      const changeStatus = yield* changePassword();
      const outcomeForAssistant = yield* outcomeWith(token);
      const outcomeForScript = yield* outcomeWith(secret);

      assert.strictEqual(changeStatus, ok);

      assert.strictEqual(outcomeForAssistant, "Unauthorized");

      assert.strictEqual(outcomeForScript, "Unauthorized");

      assert.strictEqual((yield* refresh).status, badRequest);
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
