import * as SqliteClient from "@effect/sql-sqlite-do/SqliteClient";
import { makeWithDefaults } from "drizzle-orm/effect-sqlite-do/driver";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import { sqliteLayer } from "#db/sqlite.ts";

export const layer = Layer.unwrap(
  Effect.map(SqliteClient.SqliteClient, (client) =>
    sqliteLayer(makeWithDefaults({ paramsInErrors: false }), client)
  )
);
