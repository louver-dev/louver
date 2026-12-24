import { LastOwner } from "@louver/contracts/user/owner";
import type { UserId, UserSchema } from "@louver/contracts/user/user";
import { UserNotFound } from "@louver/contracts/user/user";
import { Database } from "@louver/db/database";
import { requireOwner } from "@louver/server/access";
import { and, eq, getColumns, inArray, ne, sql } from "drizzle-orm";
import type { EffectDrizzleQueryError } from "drizzle-orm/effect-core/errors";
import * as Context from "effect/Context";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Struct from "effect/Struct";

import { AuthTables } from "../auth-tables.ts";

type User = typeof UserSchema.Type;

/** The columns that `UserSchema` describes. */
export const userColumns = ({
  users,
}: Pick<(typeof AuthTables)["Service"], "users">) =>
  Struct.pick(getColumns(users), ["createdAt", "email", "id", "name", "owner"]);

export class UserWrites extends Context.Service<UserWrites>()(
  "@louver/auth/user/writes/UserWrites",
  {
    make: Effect.gen(function* () {
      const db = yield* Database;
      const { users } = yield* AuthTables;

      const columns = userColumns({ users });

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
    }),
  }
) {
  static readonly layer = Layer.effect(this, this.make).pipe(
    Layer.provide(AuthTables.layer)
  );
}
