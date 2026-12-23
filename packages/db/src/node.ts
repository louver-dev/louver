import * as SqliteClient from "@effect/sql-sqlite-node/SqliteClient";
import { makeWithDefaults } from "drizzle-orm/effect-sqlite-node/driver";
import * as Layer from "effect/Layer";

import { sqliteLayer } from "#db/sqlite.ts";

export const layer = sqliteLayer(makeWithDefaults({ paramsInErrors: false }));

export const layerFromFile = (filename: string) =>
  layer.pipe(Layer.provide(SqliteClient.layer({ filename })));
