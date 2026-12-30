import { Database } from "@louver/db/database";
import { and, notInArray } from "drizzle-orm";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";

import { AuthTables } from "#auth/auth-tables.ts";

/** Finds the assistants that have no tokens: they did not get them yet, or all of them expired. */
export const withoutTokens = Effect.gen(function* () {
  const db = yield* Database;

  const { assistants, oauthAccessTokens, oauthRefreshTokens } =
    yield* AuthTables;

  return and(
    ...Arr.map([oauthAccessTokens, oauthRefreshTokens], (table) =>
      notInArray(
        assistants.id,
        db.select({ id: table.authorizationCodeId }).from(table)
      )
    )
  );
});
