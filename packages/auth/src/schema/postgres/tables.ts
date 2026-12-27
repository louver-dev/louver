import type { Name } from "@louver/contracts/text";
import type { AccessLimits } from "@louver/contracts/user/access-limits";
import {
  AccessLimitsSchema,
  noLimits,
} from "@louver/contracts/user/access-limits";
import type { AccessTokenIdSchema } from "@louver/contracts/user/access-token";
import type { UserId } from "@louver/contracts/user/user";
import { json } from "@louver/db/postgres-columns";
import {
  bigint,
  boolean,
  index,
  integer,
  snakeCase,
  text,
  timestamp,
} from "drizzle-orm/pg-core";

const date = () => timestamp({ withTimezone: true });

const timestamps = {
  createdAt: date().notNull(),
  updatedAt: date().notNull(),
};

export const users = snakeCase.table("louver_users", {
  id: text().$type<UserId>().primaryKey(),
  name: text().notNull(),
  email: text().notNull().unique(),
  emailVerified: boolean().notNull(),
  image: text(),
  owner: boolean().notNull(),
  twoFactorEnabled: boolean().notNull().default(false),
  ...timestamps,
});

const userId = () =>
  text()
    .$type<UserId>()
    .notNull()
    .references(() => users.id, { onDelete: "cascade" });

export const sessions = snakeCase.table(
  "louver_sessions",
  {
    id: text().primaryKey(),
    userId: userId(),
    token: text().notNull().unique(),
    expiresAt: date().notNull(),
    ipAddress: text(),
    userAgent: text(),
    ...timestamps,
  },
  (table) => [index("louver_sessions_user_idx").on(table.userId)]
);

export const accounts = snakeCase.table(
  "louver_accounts",
  {
    id: text().primaryKey(),
    userId: userId(),
    providerId: text().notNull(),
    accountId: text().notNull(),
    password: text(),
    accessToken: text(),
    accessTokenExpiresAt: date(),
    refreshToken: text(),
    refreshTokenExpiresAt: date(),
    idToken: text(),
    scope: text(),
    ...timestamps,
  },
  (table) => [index("louver_accounts_user_idx").on(table.userId)]
);

export const accessTokens = snakeCase.table(
  "louver_access_tokens",
  {
    id: text().$type<typeof AccessTokenIdSchema.Type>().primaryKey(),
    userId: userId(),
    name: text().$type<Name>().notNull(),
    secretHash: text().notNull().unique(),
    lastCharacters: text().notNull(),
    createdAt: date().notNull(),
    expiresAt: date(),
    limits: json(AccessLimitsSchema).$type<AccessLimits>().default(noLimits),
  },
  (table) => [index("louver_access_tokens_user_idx").on(table.userId)]
);

export const verifications = snakeCase.table(
  "louver_verifications",
  {
    id: text().primaryKey(),
    identifier: text().notNull(),
    value: text().notNull(),
    expiresAt: date().notNull(),
    ...timestamps,
  },
  (table) => [
    index("louver_verifications_identifier_idx").on(table.identifier),
    index("louver_verifications_value_idx").on(table.value),
  ]
);

export const rateLimits = snakeCase.table("louver_rate_limits", {
  id: text().primaryKey(),
  key: text().notNull().unique(),
  count: integer().notNull(),
  lastRequest: bigint({ mode: "number" }).notNull(),
});
