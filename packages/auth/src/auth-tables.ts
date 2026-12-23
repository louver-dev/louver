import { Database } from "@louver/db/database";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import { postgres } from "#auth/postgres.ts";
import { sqlite } from "#auth/sqlite.ts";

/** The tables for users, sessions, and sign-ins. The layer creates them in the database of Louver. */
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
