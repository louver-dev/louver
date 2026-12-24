import { assert } from "@effect/vitest";
import { Database } from "@louver/db/database";
import { onEachDatabase } from "@louver/server/test-databases";
import { eq } from "drizzle-orm";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as HttpStatus from "effect/http/HttpStatus";
import * as Struct from "effect/Struct";

import { AuthTables } from "../../src/auth-tables.ts";
import {
  agree,
  authorize,
  connect,
  exchange,
  receiveTokens,
  requestTokens,
} from "../setup/assistant.ts";
import {
  Services,
  authenticateWith,
  connectUser,
  outcomeWith,
  refreshWith,
} from "../setup/connected-user.ts";
import { join, openBrowser } from "../setup/installation.ts";

const badRequest = HttpStatus.fromLiteral("BadRequest");

onEachDatabase(Services, (it) => {
  it.effect("a code from before the disconnect never works again", () =>
    Effect.gen(function* () {
      const { assistant, client: browser, rpc, user } = yield* connectUser();
      const spare = yield* authorize(browser);
      const [connected] = yield* rpc("assistants.list", undefined);

      assert.isDefined(connected);

      yield* rpc("assistants.disconnect", { assistantId: connected.id });

      const { access_token: token } = yield* connect({ assistant, browser });

      const { status } = yield* exchange(assistant, spare);

      assert.strictEqual(status, badRequest);

      assert.deepStrictEqual(yield* authenticateWith(token), user);

      assert.lengthOf(yield* rpc("assistants.list", undefined), 1);
    })
  );

  it.effect("a code that arrives after the disconnect connects nobody", () =>
    Effect.gen(function* () {
      const { delete: deleteFrom } = yield* Database;
      const { oauthConsents } = yield* AuthTables;
      const { client: browser, rpc, user } = yield* join();
      const { client: assistant } = yield* openBrowser();
      const next = yield* authorize(browser);
      const address = yield* agree(browser, next);

      yield* deleteFrom(oauthConsents).where(eq(oauthConsents.userId, user.id));

      const tokens = yield* receiveTokens(assistant, address);
      const { status } = yield* refreshWith(assistant, tokens);

      assert.strictEqual(
        yield* outcomeWith(tokens.access_token),
        "Unauthorized"
      );

      assert.strictEqual(status, badRequest);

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
