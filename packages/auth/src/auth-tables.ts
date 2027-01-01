import { Database } from "@louver/db/database";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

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

const added = {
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

/** The tables for users, sessions, and sign-ins. The layer creates them in the database of Louver. */
export class AuthTables extends Context.Service<
  AuthTables,
  (typeof added)["tables"]
>()("@louver/auth/auth-tables/AuthTables") {
  static readonly layer = Layer.effect(
    this,
    Database.pipe(Effect.flatMap((db) => db.addTables(added)))
  );
}
