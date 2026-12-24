import * as SqliteClient from "@effect/sql-sqlite-do/SqliteClient";
import { makeWithDefaults } from "drizzle-orm/effect-sqlite-do/driver";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import { sqliteLayer } from "./sqlite.ts";

export const layer = SqliteClient.SqliteClient.pipe(
  Effect.map((client) =>
    sqliteLayer(makeWithDefaults({ paramsInErrors: false }), client)
  ),
  Layer.unwrap
);
