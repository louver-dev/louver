import { Database } from "@louver/db/database";
import { and, lt, lte, notInArray, or } from "drizzle-orm";
import * as Arr from "effect/Array";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";

import { AuthTables } from "../auth-tables.ts";

/** Deletes expired tokens, and the assistants that nobody connected within a day. Louver only logs a failure, so sign-ins continue. */
export const cleanUp = Effect.gen(function* () {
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

  const tokenTables = [oauthAccessTokens, oauthRefreshTokens];

  yield* Effect.forEach(
    tokenTables,
    (table) =>
      db
        .delete(table)
        .where(
          or(
            lte(table.expiresAt, now),
            and(
              lt(table.createdAt, hourAgo),
              notInArray(
                table.authorizationCodeId,
                db.select({ id: assistants.id }).from(assistants)
              )
            )
          )
        ),
    { concurrency: 1, discard: true }
  );

  const hasNoToken = Arr.map(tokenTables, (table) =>
    notInArray(
      assistants.id,
      db.select({ id: table.authorizationCodeId }).from(table)
    )
  );

  yield* db.delete(assistants).where(and(...hasNoToken));

  yield* db
    .delete(oauthClientAssertions)
    .where(lte(oauthClientAssertions.expiresAt, now));

  const hasNoUser = Arr.map([assistants, oauthConsents], (table) =>
    notInArray(
      oauthClients.clientId,
      db.select({ id: table.clientId }).from(table)
    )
  );

  yield* db
    .delete(oauthClients)
    .where(and(lt(oauthClients.updatedAt, dayAgo), ...hasNoUser));
}).pipe(Effect.withSpan("cleanUp"), Effect.ignoreCause({ log: "Warn" }));
