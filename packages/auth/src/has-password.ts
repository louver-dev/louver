import { Database } from "@louver/db/database";
import { and, eq, exists, isNotNull } from "drizzle-orm";
import * as Effect from "effect/Effect";

import { AuthTables } from "./auth-tables.ts";

/** Whether a row of the table of users has a password. An invited user has none until they use their link. */
export const hasPassword = Effect.gen(function* () {
  const db = yield* Database;
  const { accounts, users } = yield* AuthTables;

  return exists(
    db
      .select({ id: accounts.id })
      .from(accounts)
      .where(and(eq(accounts.userId, users.id), isNotNull(accounts.password)))
  ).mapWith(Boolean);
});
