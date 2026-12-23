import { LastOwner } from "@louver/contracts/owner";
import type { UserId, UserSchema } from "@louver/contracts/user";
import { UserNotFound } from "@louver/contracts/user";
import { Database } from "@louver/db/database";
import { requireOwner } from "@louver/server/access";
import { and, eq, getColumns, inArray, ne, sql } from "drizzle-orm";
import type { EffectDrizzleQueryError } from "drizzle-orm/effect-core/errors";
import { DateTime, Effect, Struct } from "effect";

import { AuthTables } from "#auth/auth-tables.ts";

type User = typeof UserSchema.Type;

/** Owners change users one after another, because each of them holds the row of the oldest user. */
export const makeUserWrites = Effect.gen(function* () {
  const db = yield* Database;
  const { users } = yield* AuthTables;

  const columns = Struct.pick(getColumns(users), [
    "createdAt",
    "email",
    "id",
    "name",
    "owner",
  ]);

  const isSetUp = db
    .select({ id: users.id })
    .from(users)
    .limit(1)
    .pipe(
      Effect.map((rows) => rows.length > 0),
      Effect.orDie
    );

  const oldest = db
    .select({ id: users.id })
    .from(users)
    .orderBy(users.createdAt, users.id)
    .limit(1);

  const lockUsers = db
    .update(users)
    .set({ owner: sql`${users.owner}` })
    .where(inArray(users.id, oldest))
    .returning({ id: users.id })
    .pipe(
      Effect.repeat({
        while: (locked) =>
          locked.length === 0 ? isSetUp : Effect.succeed(false),
      })
    );

  const write = <A, E, R>(
    body: Effect.Effect<A, E | EffectDrizzleQueryError, R>
  ) =>
    db
      .transaction(
        lockUsers.pipe(Effect.andThen(requireOwner), Effect.andThen(body))
      )
      .pipe(Effect.catchTag("EffectDrizzleQueryError", Effect.die));

  const requireOtherOwner = Effect.fnUntraced(function* (userId: UserId) {
    const others = yield* db.$count(
      users,
      and(users.owner, ne(users.id, userId))
    );

    return yield* others > 0 ? Effect.void : new LastOwner();
  });

  const change = Effect.fnUntraced(function* (
    userId: UserId,
    changes: Partial<Pick<User, "name" | "owner">>
  ) {
    const [user] = yield* db
      .update(users)
      .set({ ...changes, updatedAt: yield* DateTime.nowAsDate })
      .where(eq(users.id, userId))
      .returning(columns);

    return user ?? (yield* new UserNotFound({ userId }));
  });

  return { change, columns, isSetUp, requireOtherOwner, write };
});
