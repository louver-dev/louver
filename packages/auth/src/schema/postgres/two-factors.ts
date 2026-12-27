import type { UserId } from "@louver/contracts/user/user";
import {
  boolean,
  integer,
  snakeCase,
  text,
  timestamp,
} from "drizzle-orm/pg-core";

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
  verified: boolean().notNull(),
  failedVerificationCount: integer().notNull(),
  lockedUntil: timestamp({ withTimezone: true }),
});
