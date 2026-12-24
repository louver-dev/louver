import { migrations } from "./migrations/sqlite.gen.ts";
import {
  oauthClientAssertions,
  oauthClientResources,
  oauthClients,
  oauthResources,
} from "./schema/sqlite/oauth-clients.ts";
import {
  oauthAccessTokens,
  oauthConsents,
  oauthRefreshTokens,
} from "./schema/sqlite/oauth-tokens.ts";
import {
  accessTokens,
  accounts,
  rateLimits,
  sessions,
  users,
  verifications,
} from "./schema/sqlite/tables.ts";

export const sqlite = {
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
