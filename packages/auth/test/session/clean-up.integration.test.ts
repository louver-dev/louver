import { assert } from "@effect/vitest";
import { Database } from "@louver/db/database";
import { onEachDatabase } from "@louver/server/test-databases";
import { eq, inArray } from "drizzle-orm";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as HttpClientResponse from "effect/http/HttpClientResponse";
import * as HttpStatus from "effect/http/HttpStatus";
import * as Str from "effect/String";

import { AuthTables } from "#auth/auth-tables.ts";
import {
  Tokens,
  allow,
  authorize,
  authorizeParameters,
} from "#test/setup/assistant.ts";
import {
  Services,
  authenticateWith,
  connectUser,
  refreshWith,
} from "#test/setup/connected-user.ts";
import { join } from "#test/setup/installation.ts";

const hoursAgo = (hours: number) =>
  Effect.map(DateTime.now, (now) =>
    now.pipe(DateTime.subtract({ hours }), DateTime.toDate)
  );

onEachDatabase(Services, (it) => {
  it.effect("a new connection removes expired tokens of all users", () =>
    Effect.gen(function* () {
      const db = yield* Database;

      const {
        assistants,
        oauthAccessTokens,
        oauthConsents,
        oauthRefreshTokens,
      } = yield* AuthTables;

      const { current, old, waiting } = yield* Effect.all(
        { current: connectUser(), old: connectUser(), waiting: join() },
        { concurrency: "unbounded" }
      );

      const twoHoursAgo = yield* hoursAgo(2);

      const connectedEarlier = yield* db
        .update(assistants)
        .set({ connectedAt: twoHoursAgo })
        .where(inArray(assistants.userId, [current.user.id, old.user.id]))
        .returning({ userId: assistants.userId });

      assert.lengthOf(connectedEarlier, 2);

      yield* db
        .update(oauthConsents)
        .set({ updatedAt: twoHoursAgo })
        .where(eq(oauthConsents.userId, old.user.id));

      yield* allow(waiting.client);

      const expiresAt = yield* DateTime.nowAsDate;

      yield* Effect.forEach(
        [oauthAccessTokens, oauthRefreshTokens],
        (table) =>
          db
            .update(table)
            .set({ expiresAt })
            .where(eq(table.userId, old.user.id)),
        { concurrency: 1, discard: true }
      );

      yield* connectUser();

      const countRows = ({ user }: Pick<typeof old, "user">) =>
        Effect.forEach(
          [assistants, oauthAccessTokens, oauthRefreshTokens, oauthConsents],
          (table) => db.$count(table, eq(table.userId, user.id)),
          { concurrency: 1 }
        );

      const rowsOfOld = yield* countRows(old);
      const rowsOfCurrent = yield* countRows(current);
      const rowsOfWaiting = yield* countRows(waiting);

      assert.deepStrictEqual(rowsOfOld, [0, 0, 0, 0]);

      assert.deepStrictEqual(rowsOfCurrent, [1, 1, 1, 1]);

      assert.deepStrictEqual(rowsOfWaiting, [1, 0, 0, 1]);
    })
  );

  it.effect("without a connection, a refresh works for an hour only", () =>
    Effect.gen(function* () {
      const db = yield* Database;
      const { oauthRefreshTokens } = yield* AuthTables;
      const { assistant, refresh, rpc, user } = yield* connectUser();
      const [connected] = yield* rpc("assistants.list", undefined);
      const ofUser = eq(oauthRefreshTokens.userId, user.id);
      const tokens = yield* db.select().from(oauthRefreshTokens).where(ofUser);

      assert.isDefined(connected);

      yield* rpc("assistants.disconnect", { assistantId: connected.id });

      yield* db.insert(oauthRefreshTokens).values(tokens);

      const first = yield* refresh.pipe(
        Effect.flatMap(HttpClientResponse.schemaBodyJson(Tokens))
      );

      yield* db
        .update(oauthRefreshTokens)
        .set({ createdAt: yield* hoursAgo(2) })
        .where(ofUser);

      const second = yield* refreshWith(assistant, first).pipe(
        Effect.flatMap(HttpClientResponse.schemaBodyJson(Tokens))
      );

      const { status } = yield* refreshWith(assistant, second);

      assert.strictEqual(status, HttpStatus.fromLiteral("BadRequest"));
    })
  );

  it.effect("an assistant that nobody connected goes after a day", () =>
    Effect.gen(function* () {
      const db = yield* Database;
      const { oauthClients } = yield* AuthTables;

      const [{ client: browser }, { token, user }] = yield* Effect.all(
        [join(), connectUser()],
        { concurrency: "unbounded" }
      );

      const old = "https://old.test/client.json";
      const recent = "https://recent.test/client.json";

      yield* authorize(browser, old);

      const registeredEarlier = yield* db
        .update(oauthClients)
        .set({ updatedAt: yield* hoursAgo(25) })
        .where(
          inArray(oauthClients.clientId, [authorizeParameters.client_id, old])
        )
        .returning({ clientId: oauthClients.clientId });

      assert.lengthOf(registeredEarlier, 2);

      yield* authorize(browser, recent);

      yield* authorize(browser, "https://next.test/client.json");

      const left = yield* db
        .select({ clientId: oauthClients.clientId })
        .from(oauthClients)
        .where(inArray(oauthClients.clientId, [old, recent]));

      const actor = yield* authenticateWith(token);
      const pageForOld = yield* authorize(browser, old);

      assert.deepStrictEqual(left, [{ clientId: recent }]);

      assert.deepStrictEqual(actor, user);

      assert.isTrue(Str.startsWith(pageForOld, "/consent?"));
    })
  );
});
