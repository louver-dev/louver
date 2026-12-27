import { migrations } from "./migrations/sqlite.gen.ts";
import {
  oauthClientAssertions,
  oauthClientResources,
  oauthClients,
  oauthResources,
} from "./schema/sqlite/oauth-clients.ts";
import {
  assistants,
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
import { twoFactors } from "./schema/sqlite/two-factors.ts";

export const sqlite = {
  migrations,
  tables: {
    accessTokens,
    accounts,
    assistants,
    oauthAccessTokens,
    oauthClientAssertions,
    oauthClientResources,
    oauthClients,
    oauthConsents,
    oauthRefreshTokens,
    oauthResources,
    rateLimits,
    sessions,
    twoFactors,
    users,
    verifications,
  },
};
