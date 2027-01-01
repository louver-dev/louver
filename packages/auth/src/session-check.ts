import { Unauthorized } from "@louver/contracts/user/unauthorized";
import { Database } from "@louver/db/database";
import { and, eq, gt } from "drizzle-orm";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";

import { AuthTables } from "#auth/auth-tables.ts";

/** Makes the check that the session with a token still exists and did not expire. */
export const sessionCheck = Effect.gen(function* () {
  const db = yield* Database;
  const { sessions } = yield* AuthTables;

  return Effect.fnUntraced(function* (token: string) {
    const now = yield* DateTime.nowAsDate;

    const live = yield* db
      .$count(
        sessions,
        and(eq(sessions.token, token), gt(sessions.expiresAt, now))
      )
      .pipe(Effect.orDie);

    return yield* live > 0 ? Effect.void : new Unauthorized();
  });
});
