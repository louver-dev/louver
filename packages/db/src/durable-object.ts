import { SqliteClient } from "@effect/sql-sqlite-do/SqliteClient";
import { makeWithDefaults } from "drizzle-orm/effect-sqlite-do/driver";
import { Effect, Layer } from "effect";

import { sqliteLayer } from "#db/sqlite.ts";

export const layer = Layer.unwrap(
  Effect.map(SqliteClient, (client) =>
    sqliteLayer(makeWithDefaults({ paramsInErrors: false }), client)
  )
);
