import type { LanguageSchema } from "@louver/contracts/user/language";
import type { UserId } from "@louver/contracts/user/user";
import { integer, snakeCase, text, timestamp } from "drizzle-orm/pg-core";

import { users, verifications } from "./tables.ts";

/** The mails that wait. A mail without a link says that the password changed. */
export const mails = snakeCase.table("louver_mails", {
  id: text().primaryKey(),
  userId: text()
    .$type<UserId>()
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  linkId: text().references(() => verifications.id, { onDelete: "cascade" }),
  language: text().$type<typeof LanguageSchema.Type>().notNull(),
  createdAt: timestamp({ withTimezone: true }).notNull(),
  attempts: integer().notNull(),
  /** Empty if the mail server refused the mail for good. Then only other settings can help. */
  dueAt: timestamp({ withTimezone: true }),
  /** Changes with the mail settings, and is empty before the first attempt. */
  triedWith: text(),
});
