import { Database } from "@louver/db/database";
import { and, inArray, lt, lte, notInArray, or } from "drizzle-orm";
import * as Arr from "effect/Array";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";

import { AuthTables } from "#auth/auth-tables.ts";
import { withoutTokens } from "#auth/user/without-tokens.ts";

/** Deletes expired tokens, connections that got no tokens within an hour, and the assistants that nobody connected within a day. */
export const deleteOldConnections = Effect.gen(function* () {
  const db = yield* Database;

  const {
    assistants,
    oauthAccessTokens,
    oauthClientAssertions,
    oauthClients,
    oauthConsents,
    oauthRefreshTokens,
  } = yield* AuthTables;

  const time = yield* DateTime.now;
  const now = DateTime.toDate(time);
  const hourAgo = time.pipe(DateTime.subtract({ hours: 1 }), DateTime.toDate);
  const dayAgo = time.pipe(DateTime.subtract({ days: 1 }), DateTime.toDate);

  const { authorizationCodeId, createdAt, expiresAt } = oauthRefreshTokens;
  const hasNoToken = yield* withoutTokens;
  const connected = db.select({ id: assistants.id }).from(assistants);

  const startedAnHourAgo = db
    .select({ id: authorizationCodeId })
    .from(oauthRefreshTokens)
    .where(lt(createdAt, hourAgo));

  const hasNoUser = Arr.map([assistants, oauthConsents], (table) =>
    notInArray(
      oauthClients.clientId,
      db.select({ id: table.clientId }).from(table)
    )
  );

  yield* Effect.all(
    [
      db.delete(oauthAccessTokens).where(lte(oauthAccessTokens.expiresAt, now)),
      db
        .delete(oauthRefreshTokens)
        .where(
          or(
            lte(expiresAt, now),
            and(
              inArray(authorizationCodeId, startedAnHourAgo),
              notInArray(authorizationCodeId, connected)
            )
          )
        ),
      db
        .delete(assistants)
        .where(and(lt(assistants.connectedAt, hourAgo), hasNoToken)),
      db.delete(oauthConsents).where(lt(oauthConsents.updatedAt, hourAgo)),
      db
        .delete(oauthClientAssertions)
        .where(lte(oauthClientAssertions.expiresAt, now)),
      db
        .delete(oauthClients)
        .where(and(lt(oauthClients.updatedAt, dayAgo), ...hasNoUser)),
    ],
    { concurrency: 1, discard: true }
  );
}).pipe(Effect.withSpan("deleteOldConnections"));

/** Like `deleteOldConnections`, but Louver only logs a failure, so sign-ins continue. */
export const cleanUp = Effect.ignoreCause(deleteOldConnections, {
  log: "Warn",
});
