import { Database } from "@louver/db/database";
import { Secrets } from "@louver/server/secrets";
import { and, eq, gt, lte } from "drizzle-orm";
import * as DateTime from "effect/DateTime";
import type * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";

import { AuthTables } from "#auth/auth-tables.ts";

const idOf = Effect.fnUntraced(function* (name: string) {
  const { hash } = yield* Secrets;

  return yield* hash(`claim:${name}`);
});

/** Takes `name` for a while. Of all the requests that want it at the same time, only one gets `true`. */
export const claim = Effect.fn("claim")(function* (
  name: string,
  duration: Duration.Input
) {
  const db = yield* Database;
  const { verifications } = yield* AuthTables;
  const now = yield* DateTime.now;
  const createdAt = DateTime.toDate(now);

  const expiresAt = now.pipe(DateTime.addDuration(duration), DateTime.toDate);

  const id = yield* idOf(name);

  const taken = yield* db
    .insert(verifications)
    .values({
      createdAt,
      expiresAt,
      id,
      identifier: id,
      updatedAt: createdAt,
      value: "claimed",
    })
    .onConflictDoUpdate({
      set: { expiresAt },
      setWhere: lte(verifications.expiresAt, createdAt),
      target: verifications.id,
    })
    .returning({ id: verifications.id })
    .pipe(Effect.orDie);

  return taken.length > 0;
});

/** Until when `name` is taken. */
export const claimedUntil = Effect.fn("claimedUntil")(function* (name: string) {
  const db = yield* Database;
  const { verifications } = yield* AuthTables;
  const { expiresAt } = verifications;
  const now = yield* DateTime.nowAsDate;
  const id = yield* idOf(name);

  const [taken] = yield* db
    .select({ expiresAt })
    .from(verifications)
    .where(and(eq(verifications.id, id), gt(expiresAt, now)))
    .pipe(Effect.orDie);

  return Option.fromUndefinedOr(taken?.expiresAt);
});

/** Gives `name` back before its time is over. */
export const release = Effect.fn("release")(function* (name: string) {
  const db = yield* Database;
  const { verifications } = yield* AuthTables;
  const id = yield* idOf(name);

  yield* db
    .delete(verifications)
    .where(eq(verifications.id, id))
    .pipe(Effect.orDie);
});
