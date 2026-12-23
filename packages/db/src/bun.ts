import * as SqliteClient from "@effect/sql-sqlite-bun/SqliteClient";
import { makeWithDefaults } from "drizzle-orm/effect-sqlite-bun/driver";
import { Layer } from "effect";

import { sqliteLayer } from "#db/sqlite.ts";

export const layer = sqliteLayer(makeWithDefaults({ paramsInErrors: false }));

/** Opens the SQLite file, or creates it, and creates the tables of Louver. */
export const layerFromFile = (filename: string) =>
  layer.pipe(Layer.provide(SqliteClient.layer({ filename })));
