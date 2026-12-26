import type { AccessLimits } from "@louver/contracts/user/access-limits";
import {
  AccessLimitsSchema,
  noLimits,
} from "@louver/contracts/user/access-limits";
import type { UserId } from "@louver/contracts/user/user";
import { json } from "@louver/db/sqlite-columns";
import { index, integer, snakeCase, text } from "drizzle-orm/sqlite-core";

import { oauthClients } from "./oauth-clients.ts";
import { users } from "./tables.ts";

const date = () => integer({ mode: "timestamp_ms" });

const parties = () => ({
  clientId: text()
    .notNull()
    .references(() => oauthClients.clientId, { onDelete: "cascade" }),
  userId: text()
    .$type<UserId>()
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
});

const grant = () => ({
  ...parties(),
  referenceId: text(),
  scopes: text().notNull(),
  resources: text(),
  requestedUserInfoClaims: text(),
  createdAt: date().notNull(),
});

const token = () => ({
  ...grant(),
  token: text().notNull().unique(),
  sessionId: text(),
  authorizationCodeId: text().notNull(),
  confirmation: text(),
  expiresAt: date().notNull(),
  revoked: date(),
});

export const oauthRefreshTokens = snakeCase.table(
  "louver_oauth_refresh_tokens",
  {
    id: text().primaryKey(),
    ...token(),
    authTime: date(),
    rotatedAt: date(),
    rotationReplayResponse: text(),
    rotationReplayExpiresAt: date(),
  },
  (table) => [
    index("louver_oauth_refresh_tokens_client_idx").on(table.clientId),
    index("louver_oauth_refresh_tokens_code_idx").on(table.authorizationCodeId),
    index("louver_oauth_refresh_tokens_session_idx").on(table.sessionId),
    index("louver_oauth_refresh_tokens_user_idx").on(table.userId),
  ]
);

export const oauthAccessTokens = snakeCase.table(
  "louver_oauth_access_tokens",
  {
    id: text().primaryKey(),
    ...token(),
    refreshId: text().references(() => oauthRefreshTokens.id, {
      onDelete: "cascade",
    }),
  },
  (table) => [
    index("louver_oauth_access_tokens_client_idx").on(table.clientId),
    index("louver_oauth_access_tokens_code_idx").on(table.authorizationCodeId),
    index("louver_oauth_access_tokens_refresh_idx").on(table.refreshId),
    index("louver_oauth_access_tokens_session_idx").on(table.sessionId),
    index("louver_oauth_access_tokens_user_idx").on(table.userId),
  ]
);

export const oauthConsents = snakeCase.table(
  "louver_oauth_consents",
  {
    id: text().primaryKey(),
    ...grant(),
    updatedAt: date().notNull(),
  },
  (table) => [
    index("louver_oauth_consents_client_idx").on(table.clientId),
    index("louver_oauth_consents_user_idx").on(table.userId),
  ]
);

export const assistants = snakeCase.table(
  "louver_assistants",
  {
    id: text().primaryKey(),
    ...parties(),
    connectedAt: date().notNull(),
    limits: json(AccessLimitsSchema).$type<AccessLimits>().default(noLimits),
  },
  (table) => [
    index("louver_assistants_client_idx").on(table.clientId),
    index("louver_assistants_user_idx").on(table.userId),
  ]
);
