import {
  index,
  integer,
  snakeCase,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";

import { users } from "./tables.ts";

const boolean = () => integer({ mode: "boolean" });
const date = () => integer({ mode: "timestamp_ms" });

export const oauthClients = snakeCase.table(
  "louver_oauth_clients",
  {
    id: text().primaryKey(),
    clientId: text().notNull().unique(),
    clientDiscoveryId: text(),
    clientSecret: text(),
    name: text(),
    uri: text(),
    icon: text(),
    tos: text(),
    policy: text(),
    contacts: text(),
    softwareId: text(),
    softwareVersion: text(),
    softwareStatement: text(),
    applicationType: text(),
    redirectUris: text().notNull(),
    postLogoutRedirectUris: text(),
    backchannelLogoutUri: text(),
    backchannelLogoutSessionRequired: boolean(),
    tokenEndpointAuthMethod: text(),
    jwks: text(),
    jwksUri: text(),
    grantTypes: text(),
    responseTypes: text(),
    scopes: text(),
    clientCredentialsScopes: text(),
    subjectType: text(),
    disabled: boolean(),
    skipConsent: boolean(),
    enableEndSession: boolean(),
    requirePKCE: boolean(),
    dpopBoundAccessTokens: boolean(),
    referenceId: text(),
    metadata: text(),
    userId: text().references(() => users.id, { onDelete: "cascade" }),
    createdAt: date(),
    updatedAt: date(),
  },
  (table) => [index("louver_oauth_clients_user_idx").on(table.userId)]
);

export const oauthResources = snakeCase.table("louver_oauth_resources", {
  id: text().primaryKey(),
  identifier: text().notNull().unique(),
  name: text().notNull(),
  accessTokenTtl: integer(),
  refreshTokenTtl: integer(),
  signingAlgorithm: text(),
  signingKeyId: text(),
  allowedScopes: text(),
  customClaims: text(),
  dpopBoundAccessTokensRequired: boolean(),
  disabled: boolean(),
  policyVersion: integer(),
  metadata: text(),
  createdAt: date(),
  updatedAt: date(),
});

export const oauthClientResources = snakeCase.table(
  "louver_oauth_client_resources",
  {
    id: text().primaryKey(),
    clientId: text()
      .notNull()
      .references(() => oauthClients.clientId, { onDelete: "cascade" }),
    resourceId: text()
      .notNull()
      .references(() => oauthResources.identifier, { onDelete: "cascade" }),
    metadata: text(),
    createdAt: date(),
  },
  (table) => [
    uniqueIndex("louver_oauth_client_resources_client_resource_unique").on(
      table.clientId,
      table.resourceId
    ),
    index("louver_oauth_client_resources_resource_idx").on(table.resourceId),
  ]
);

export const oauthClientAssertions = snakeCase.table(
  "louver_oauth_client_assertions",
  { id: text().primaryKey(), expiresAt: date().notNull() }
);
