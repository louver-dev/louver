import { Database } from "@louver/db/database";
import type { LouverDatabase } from "@louver/db/louver-database";
import { Attributes } from "@louver/server/attributes";
import { EntryTimes } from "@louver/server/entry-times";
import { Secrets } from "@louver/server/secrets";
import { and, inArray, isNull, lt, lte } from "drizzle-orm";
import type { SQL } from "drizzle-orm";
import type { SQLiteColumn, SQLiteTable } from "drizzle-orm/sqlite-core";
import * as Context from "effect/Context";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Ref from "effect/Ref";
import * as Schedule from "effect/Schedule";
import type * as Scope from "effect/Scope";

import { AuthTables } from "#auth/auth-tables.ts";
import { claim, claimedUntil } from "#auth/session/claims.ts";
import { deleteOldConnections } from "#auth/session/clean-up.ts";

type Services = Attributes | AuthTables | EntryTimes | LouverDatabase | Secrets;

const turn = "daily-clean-up";

const rowsAtOnce = 100;
const pause = "10 millis";

const untilDone = <E, R>(deleteSome: Effect.Effect<number, E, R>) =>
  Effect.repeat(deleteSome, {
    schedule: Schedule.spaced(pause),
    while: (deleted) => deleted === rowsAtOnce,
  });

const deleteWhere = Effect.fnUntraced(function* (
  table: SQLiteTable & { readonly id: SQLiteColumn },
  isOver: SQL | undefined
) {
  const db = yield* Database;
  const { id } = table;
  const some = db.select({ id }).from(table).where(isOver).limit(rowsAtOnce);

  yield* db
    .delete(table)
    .where(inArray(id, some))
    .returning({ id })
    .pipe(
      Effect.map(({ length }) => length),
      untilDone
    );
});

const deleteWhatIsOver = Effect.gen(function* () {
  const { accessTokens, mails, rateLimits, sessions, verifications } =
    yield* AuthTables;

  const time = yield* DateTime.now;
  const now = DateTime.toDate(time);
  const hourAgo = DateTime.subtract(time, { hours: 1 });
  const threeDaysAgo = DateTime.subtract(time, { days: 3 });
  const monthAgo = DateTime.subtract(time, { days: 30 });

  yield* deleteWhere(sessions, lte(sessions.expiresAt, now));

  yield* deleteWhere(verifications, lte(verifications.expiresAt, now));

  yield* deleteWhere(
    rateLimits,
    lt(rateLimits.lastRequest, DateTime.toEpochMillis(hourAgo))
  );

  yield* deleteWhere(
    mails,
    and(
      isNull(mails.dueAt),
      isNull(mails.linkId),
      lt(mails.createdAt, DateTime.toDate(threeDaysAgo))
    )
  );

  yield* deleteWhere(
    accessTokens,
    lte(accessTokens.expiresAt, DateTime.toDate(monthAgo))
  );

  yield* deleteOldConnections;
});

const deleteOld = Effect.gen(function* () {
  const attributes = yield* Attributes;
  const entryTimes = yield* EntryTimes;

  yield* deleteWhatIsOver;

  yield* attributes.deleteOld;

  yield* untilDone(entryTimes.deleteSome(rowsAtOnce));
});

const logFailure = Effect.ignoreCause({
  log: "Warn",
  message: "Louver could not clean up. It tries again in a day.",
});

const takeTurn = Effect.fnUntraced(function* (scope: Scope.Scope) {
  const isDue = yield* claim(turn, "1 day");

  if (isDue) {
    yield* deleteOld.pipe(logFailure, Effect.forkIn(scope));
  }
});

const nextTurn = claimedUntil(turn).pipe(
  Effect.catchCause(() => Effect.succeedNone)
);

/** Deletes what nobody can use any more: ended sessions, expired links and codes, old counts of the sign-in limit, mails that the mail server refused for good, what assistants left behind, the attributes of users that no app described for 30 days, and the entries of the audit log that are older than `EntryTimes` allows. An expired access token stays in the list for 30 days, so that the user sees why a script stopped. A token that stopped because of `MaxTokenLifetime` stays longer, because the operator can change that. */
export class DailyCleanUp extends Context.Service<
  DailyCleanUp,
  {
    /** Cleans up if the last time is a day ago, and plans the next call. It does not wait until everything is deleted, so that the mails can go on. A failure only goes to the log. Louver then tries again a day later, or after the next start if it could not store that it began. */
    readonly run: Effect.Effect<void>;
  }
>()("@louver/auth/daily-clean-up/DailyCleanUp") {
  static readonly layer = ({
    wakeAt,
  }: {
    /** Plans the next call of `run`. It replaces the plan before. */
    readonly wakeAt: (time: Date) => Effect.Effect<void>;
  }) =>
    Layer.effect(
      this,
      Effect.gen(function* () {
        const services = yield* Effect.context<Services>();

        const scope = yield* Effect.scope;

        const plan = Effect.fnUntraced(function* (otherwise: DateTime.Utc) {
          const until = yield* nextTurn;

          const next = Option.getOrElse(until, () =>
            DateTime.toDate(otherwise)
          );

          yield* wakeAt(next);

          return next;
        });

        const planned = yield* Effect.flatMap(DateTime.now, plan).pipe(
          Effect.flatMap(Ref.make)
        );

        return {
          run: Effect.gen(function* () {
            const now = yield* DateTime.now;
            const next = yield* Ref.get(planned);

            if (DateTime.toDate(now) < next) {
              return yield* wakeAt(next);
            }

            yield* logFailure(takeTurn(scope));

            const later = yield* now.pipe(DateTime.add({ days: 1 }), plan);

            return yield* Ref.set(planned, later);
          }).pipe(
            Effect.withSpan("DailyCleanUp.run"),
            Effect.provideContext(services)
          ),
        };
      })
    ).pipe(
      Layer.provide([
        Attributes.layer,
        AuthTables.layer,
        EntryTimes.layer,
        Secrets.layer,
      ])
    );
}
