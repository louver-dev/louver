import { migrations } from "./migrations/postgres.gen.ts";
import {
  oauthClientAssertions,
  oauthClientResources,
  oauthClients,
  oauthResources,
} from "./schema/postgres/oauth-clients.ts";
import {
  oauthAccessTokens,
  oauthConsents,
  oauthRefreshTokens,
} from "./schema/postgres/oauth-tokens.ts";
import {
  accessTokens,
  accounts,
  rateLimits,
  sessions,
  users,
  verifications,
} from "./schema/postgres/tables.ts";

export const postgres = {
  migrations,
  tables: {
    accessTokens,
    accounts,
    oauthAccessTokens,
    oauthClientAssertions,
    oauthClientResources,
    oauthClients,
    oauthConsents,
    oauthRefreshTokens,
    oauthResources,
    rateLimits,
    sessions,
    users,
    verifications,
  },
};
