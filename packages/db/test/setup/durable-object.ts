import assert from "node:assert/strict";

import * as SqliteClient from "@effect/sql-sqlite-do/SqliteClient";
import { layer } from "@louver/db/durable-object";
import { Cause, Effect, Exit, Record } from "effect";
import { SqlClient } from "effect/sql/SqlClient";

import { migrateSqlite } from "#db/migrate.ts";

import { scenarios } from "./scenarios.ts";
import {
  afterRebuild,
  first,
  readState,
  rebuildParents,
  sqliteMigrations,
} from "./sqlite-migrations.ts";
import { startsTogetherAndAgain } from "./starts.ts";

export type Storage = NonNullable<SqliteClient.SqliteClientConfig["storage"]>;

const failedStartNextToGoodOne = Effect.gen(function* () {
  const sql = yield* SqlClient;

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

  assert.deepEqual(yield* readState, afterRebuild);
});

const tests: Readonly<
  Record<
    string,
    Effect.Effect<void, unknown, SqliteClient.SqliteClient | SqlClient>
  >
> = {
  ...Record.map(scenarios, Effect.provide(layer)),
  ...sqliteMigrations,
  "a failed start next to a good one loses no rows": failedStartNextToGoodOne,
  "starts together and again on its data": startsTogetherAndAgain(layer),
};

const run = Effect.fnUntraced(function* (storage: Storage, request: Request) {
  const { searchParams } = new URL(request.url);

  const test = Record.get(tests, searchParams.get("test") ?? "");

  const exit = yield* Effect.fromOption(test).pipe(
    Effect.flatten,
    Effect.provide(SqliteClient.layer({ storage })),
    Effect.exit
  );

  return new Response(Exit.isSuccess(exit) ? "" : Cause.pretty(exit.cause));
});

export class Louver {
  readonly fetch: (request: Request) => Promise<Response>;

  constructor({ storage }: { readonly storage: Storage }) {
    this.fetch = (request) => Effect.runPromise(run(storage, request));
  }
}
