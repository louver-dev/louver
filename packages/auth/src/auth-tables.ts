import { Database } from "@louver/db/database";
import { Context, Effect, Layer } from "effect";

import { postgres } from "#auth/postgres.ts";
import { sqlite } from "#auth/sqlite.ts";

/** The tables for users and sessions. Only an app that uses this package gets them. */
export class AuthTables extends Context.Service<AuthTables>()(
  "@louver/auth/auth-tables/AuthTables",
  {
    make: Effect.flatMap(Database, ({ addTables }) =>
      addTables({ postgres, sqlite })
    ),
  }
) {
  static readonly layer = Layer.effect(this, this.make);
}
