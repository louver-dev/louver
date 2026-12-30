import assert from "node:assert/strict";

import { layer } from "@louver/db/durable-object";
import * as Effect from "effect/Effect";
import * as Record from "effect/Record";
import * as SqlClient from "effect/sql/SqlClient";

import { migrateSqlite } from "#db/migrate.ts";
import { scenarios } from "#test/scenarios.ts";
import { startsTogetherAndAgain } from "#test/scenarios/starts.ts";

import type { DurableObject } from "./in-durable-object.ts";
import { durableObject } from "./in-durable-object.ts";
import {
  afterRebuild,
  first,
  readState,
  rebuildParents,
  sqliteMigrations,
} from "./sqlite-migrations.ts";

const failedStartNextToGoodOne = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;

  const start = (migrations: Readonly<Record<string, string>>) =>
    migrateSqlite(sql, migrations, sql);

  const rebuilt = { ...first, "2_rebuild": rebuildParents };

  yield* start(first);

  yield* Effect.all(
    [
      Effect.flip(start({ ...rebuilt, "3_broken": "DROP TABLE missing" })),
      start(rebuilt),
    ],
    { concurrency: "unbounded" }
  );

  const stateAfterBothStarts = yield* readState;

  assert.deepEqual(stateAfterBothStarts, afterRebuild);
});

export const Louver: DurableObject = durableObject({
  ...Record.map(scenarios, Effect.provide(layer)),
  ...sqliteMigrations,
  "a failed start next to a good one loses no rows": failedStartNextToGoodOne,
  "starts together and again on its data": startsTogetherAndAgain(layer),
});
