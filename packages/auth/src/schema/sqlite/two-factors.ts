import type { UserId } from "@louver/contracts/user/user";
import { integer, snakeCase, text } from "drizzle-orm/sqlite-core";

import { users } from "./tables.ts";

export const twoFactors = snakeCase.table("louver_two_factors", {
  id: text().primaryKey(),
  userId: text()
    .$type<UserId>()
    .notNull()
    .unique()
    .references(() => users.id, { onDelete: "cascade" }),
  secret: text().notNull(),
  backupCodes: text().notNull(),
  verified: integer({ mode: "boolean" }).notNull(),
  failedVerificationCount: integer().notNull(),
  lockedUntil: integer({ mode: "timestamp_ms" }),
});
