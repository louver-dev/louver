import { migrations } from "#auth/migrations/sqlite.gen.ts";
import { mailBrand } from "#auth/schema/sqlite/mail-brand.ts";
import { mails } from "#auth/schema/sqlite/mails.ts";
import {
  oauthClientAssertions,
  oauthClientResources,
  oauthClients,
  oauthResources,
} from "#auth/schema/sqlite/oauth-clients.ts";
import {
  assistants,
  oauthAccessTokens,
  oauthConsents,
  oauthRefreshTokens,
} from "#auth/schema/sqlite/oauth-tokens.ts";
import {
  accessTokens,
  accounts,
  rateLimits,
  sessions,
  users,
  verifications,
} from "#auth/schema/sqlite/tables.ts";
import { twoFactors } from "#auth/schema/sqlite/two-factors.ts";

export const sqlite = {
  migrations,
  tables: {
    accessTokens,
    accounts,
    assistants,
    mailBrand,
    mails,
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
