import { Forbidden } from "@louver/contracts/project/access";
import { LastOwner } from "@louver/contracts/user/owner";
import type { UserId, UserSchema } from "@louver/contracts/user/user";
import { UserNotFound } from "@louver/contracts/user/user";
import type { TransactionError } from "@louver/db/database";
import { Database } from "@louver/db/database";
import { requireOwner } from "@louver/server/access";
import { requireSession } from "@louver/server/caller-session";
import { and, eq, getColumns, inArray, ne, sql } from "drizzle-orm";
import type { SQL } from "drizzle-orm";
import type { EffectDrizzleQueryError as QueryFailed } from "drizzle-orm/effect-core/errors";
import * as Context from "effect/Context";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Struct from "effect/Struct";

import { AuthTables } from "#auth/auth-tables.ts";
import { hasPassword } from "#auth/has-password.ts";

type User = typeof UserSchema.Type;

/** The columns that `UserSchema` describes. */
export const userColumns = ({
  users,
}: Pick<(typeof AuthTables)["Service"], "users">) =>
  Struct.pick(getColumns(users), [
    "createdAt",
    "email",
    "id",
    "name",
    "owner",
    "twoFactorEnabled",
  ]);

/** Changes the table of users so that an owner who can sign in always remains. */
export class UserWrites extends Context.Service<
  UserWrites,
  {
    /** Whether a row of the table of users has a password. An invited user has none until they use their link. */
    readonly canSignIn: SQL<boolean>;
    readonly isSetUp: Effect.Effect<boolean>;
    /** Runs a change that only an owner can make, in a transaction. All these changes run one after another. */
    readonly write: <A, E, R>(
      body: Effect.Effect<A, E, R>
    ) => Effect.Effect<A, Forbidden | TransactionError<E>, R>;
    /** Fails if no owner who can sign in would remain without this user. */
    readonly requireOtherOwner: (
      userId: UserId
    ) => Effect.Effect<void, LastOwner | QueryFailed>;
    readonly find: (
      userId: UserId
    ) => Effect.Effect<User, QueryFailed | UserNotFound>;
    readonly change: (
      userId: UserId,
      changes: Partial<Pick<User, "name" | "owner">>
    ) => Effect.Effect<User, QueryFailed | UserNotFound>;
  }
>()("@louver/auth/user/writes/UserWrites") {
  static readonly layer = Layer.effect(
    this,
    Effect.gen(function* () {
      const db = yield* Database;
      const { users } = yield* AuthTables;

      const canSignIn = yield* hasPassword;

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

      const write = <A, E, R>(body: Effect.Effect<A, E, R>) =>
        db.transaction(
          lockUsers.pipe(
            Effect.andThen(
              requireSession(() => new Forbidden({ needs: "owner" }))
            ),
            Effect.andThen(requireOwner),
            Effect.andThen(body)
          )
        );

      const requireOtherOwner = Effect.fnUntraced(function* (userId: UserId) {
        const others = yield* db.$count(
          users,
          and(users.owner, ne(users.id, userId), canSignIn)
        );

        return yield* others > 0 ? Effect.void : new LastOwner();
      });

      const find = Effect.fnUntraced(function* (userId: UserId) {
        const [user] = yield* db
          .select(userColumns({ users }))
          .from(users)
          .where(eq(users.id, userId));

        return user ?? (yield* new UserNotFound({ userId }));
      });

      const change = Effect.fnUntraced(function* (
        userId: UserId,
        changes: Partial<Pick<User, "name" | "owner">>
      ) {
        const [user] = yield* db
          .update(users)
          .set({ ...changes, updatedAt: yield* DateTime.nowAsDate })
          .where(eq(users.id, userId))
          .returning(userColumns({ users }));

        return user ?? (yield* new UserNotFound({ userId }));
      });

      return UserWrites.of({
        canSignIn,
        change,
        find,
        isSetUp,
        requireOtherOwner,
        write,
      });
    })
  );
}
