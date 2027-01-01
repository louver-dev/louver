import { migrations } from "#auth/migrations/postgres.gen.ts";
import { mailBrand } from "#auth/schema/postgres/mail-brand.ts";
import { mails } from "#auth/schema/postgres/mails.ts";
import {
  oauthClientAssertions,
  oauthClientResources,
  oauthClients,
  oauthResources,
} from "#auth/schema/postgres/oauth-clients.ts";
import {
  assistants,
  oauthAccessTokens,
  oauthConsents,
  oauthRefreshTokens,
} from "#auth/schema/postgres/oauth-tokens.ts";
import {
  accessTokens,
  accounts,
  rateLimits,
  sessions,
  users,
  verifications,
} from "#auth/schema/postgres/tables.ts";
import { twoFactors } from "#auth/schema/postgres/two-factors.ts";

export const postgres = {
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
