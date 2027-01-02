import type { Forbidden } from "@louver/contracts/project/access";
import type { LastOwner } from "@louver/contracts/user/owner";
import { UserStillExists } from "@louver/contracts/user/still-exists";
import type { UserId, UserNotFound } from "@louver/contracts/user/user";
import { Database } from "@louver/db/database";
import { Audit, events } from "@louver/server/audit";
import { Members } from "@louver/server/members";
import { nameRemover } from "@louver/server/name-remover";
import { eq } from "drizzle-orm";
import * as Effect from "effect/Effect";

import { AuthTables } from "#auth/auth-tables.ts";
import { PasswordLinks } from "#auth/password-links.ts";

import { UserWrites } from "./writes.ts";

export interface UserRemoval {
  /** Deletes the user, ends all their sessions, and removes them from all projects. */
  readonly remove: (
    userId: UserId
  ) => Effect.Effect<void, Forbidden | LastOwner | UserNotFound>;
  /** Does what `remove` and `removeName` do, both or none of them. A user who is already gone is no error. */
  readonly removeWithName: (
    userId: UserId
  ) => Effect.Effect<void, Forbidden | LastOwner>;
  /** Takes the name of a removed user out of the audit log. The entries stay, with the id of the user. Nobody can undo it. */
  readonly removeName: (
    userId: UserId
  ) => Effect.Effect<void, Forbidden | UserStillExists>;
}

/** Removes users, and their names from the audit log. Each change needs an owner. */
export const userRemoval = Effect.gen(function* () {
  const db = yield* Database;
  const audit = yield* Audit;
  const links = yield* PasswordLinks;
  const members = yield* Members;
  const takeNameOut = yield* nameRemover;
  const { users } = yield* AuthTables;
  const { find, requireOtherOwner, write } = yield* UserWrites;

  const deleteUser = Effect.fnUntraced(function* (userId: UserId) {
    yield* requireOtherOwner(userId);

    yield* find(userId);

    yield* audit.record(events["user.removed"].make({ userId }));

    yield* db.delete(users).where(eq(users.id, userId));

    yield* links.revoke(userId);

    yield* members.removeUser(userId);
  });

  const removal: UserRemoval = {
    remove: Effect.fn("Users.remove")((userId) => write(deleteUser(userId))),

    removeWithName: Effect.fn("Users.removeWithName")((userId) =>
      write(
        deleteUser(userId).pipe(
          Effect.catchTag("UserNotFound", () => Effect.void),
          Effect.andThen(takeNameOut(userId))
        )
      )
    ),

    removeName: Effect.fn("Users.removeName")((userId) =>
      write(
        Effect.gen(function* () {
          const existing = yield* db.$count(users, eq(users.id, userId));

          return yield* existing > 0
            ? new UserStillExists({ userId })
            : takeNameOut(userId);
        })
      )
    ),
  };

  return removal;
});
