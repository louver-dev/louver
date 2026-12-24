import { Database } from "@louver/db/database";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import { postgres } from "./postgres.ts";
import { sqlite } from "./sqlite.ts";

/** The tables for users, sessions, and sign-ins. The layer creates them in the database of Louver. */
export class AuthTables extends Context.Service<
  AuthTables,
  (typeof sqlite)["tables"]
>()("@louver/auth/auth-tables/AuthTables") {
  static readonly layer = Layer.effect(
    this,
    Database.pipe(
      Effect.flatMap(({ addTables }) => addTables({ postgres, sqlite }))
    )
  );
}
