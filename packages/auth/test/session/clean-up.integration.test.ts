import { assert } from "@effect/vitest";
import { Database } from "@louver/db/database";
import { onEachDatabase } from "@louver/server/test-databases";
import { eq, inArray } from "drizzle-orm";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Str from "effect/String";

import { AuthTables } from "../../src/auth-tables.ts";
import { authorize } from "../setup/assistant.ts";
import {
  Services,
  authenticateWith,
  connectUser,
} from "../setup/connected-user.ts";
import { join } from "../setup/installation.ts";

const hoursAgo = (hours: number) =>
  Effect.map(DateTime.now, (now) =>
    now.pipe(DateTime.subtract({ hours }), DateTime.toDate)
  );

onEachDatabase(Services, (it) => {
  it.effect("a new connection removes expired tokens of all users", () =>
    Effect.gen(function* () {
      const { $count, update } = yield* Database;

      const { assistants, oauthAccessTokens, oauthRefreshTokens } =
        yield* AuthTables;

      const old = yield* connectUser();
      const current = yield* connectUser();
      const expiresAt = yield* DateTime.nowAsDate;

      yield* Effect.forEach(
        [oauthAccessTokens, oauthRefreshTokens],
        (table) =>
          update(table).set({ expiresAt }).where(eq(table.userId, old.user.id)),
        { concurrency: 1, discard: true }
      );

      yield* connectUser();

      const countRows = ({ user }: typeof old) =>
        Effect.forEach(
          [assistants, oauthAccessTokens, oauthRefreshTokens],
          (table) => $count(table, eq(table.userId, user.id)),
          { concurrency: 1 }
        );

      assert.deepStrictEqual(yield* countRows(old), [0, 0, 0]);

      assert.deepStrictEqual(yield* countRows(current), [1, 1, 1]);
    })
  );

  it.effect("tokens without a connection stay for an hour", () =>
    Effect.gen(function* () {
      const { insert, select } = yield* Database;
      const { oauthAccessTokens } = yield* AuthTables;
      const { rpc, user } = yield* connectUser("mcp");
      const [connected] = yield* rpc("assistants.list", undefined);
      const ofUser = eq(oauthAccessTokens.userId, user.id);
      const createdAt = yield* hoursAgo(2);

      const [token] = yield* select().from(oauthAccessTokens).where(ofUser);

      assert.isDefined(connected);

      assert.isDefined(token);

      yield* rpc("assistants.disconnect", { assistantId: connected.id });

      yield* insert(oauthAccessTokens).values([
        token,
        { ...token, createdAt, id: `${token.id} old`, token: "old" },
      ]);

      yield* connectUser();

      const left = yield* select().from(oauthAccessTokens).where(ofUser);

      assert.deepStrictEqual(left, [token]);
    })
  );

  it.effect("an assistant that nobody connected goes after a day", () =>
    Effect.gen(function* () {
      const { select, update } = yield* Database;
      const { oauthClients } = yield* AuthTables;
      const { client: browser } = yield* join();
      const { token, user } = yield* connectUser();

      const old = "https://old.test/client.json";
      const recent = "https://recent.test/client.json";

      yield* authorize(browser, old);

      yield* update(oauthClients).set({ updatedAt: yield* hoursAgo(25) });

      yield* authorize(browser, recent);

      yield* authorize(browser, "https://next.test/client.json");

      const left = yield* select({ clientId: oauthClients.clientId })
        .from(oauthClients)
        .where(inArray(oauthClients.clientId, [old, recent]));

      assert.deepStrictEqual(left, [{ clientId: recent }]);

      assert.deepStrictEqual(yield* authenticateWith(token), user);

      assert.isTrue(
        Str.startsWith(yield* authorize(browser, old), "/consent?")
      );
    })
  );
});
