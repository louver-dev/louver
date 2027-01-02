import assert from "node:assert/strict";

import { AuditEventSchema } from "@louver/contracts/audit/event";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import type * as Layer from "effect/Layer";
import * as Record from "effect/Record";
import * as Schema from "effect/Schema";
import * as SqlClient from "effect/sql/SqlClient";

import { Database } from "#db/database.ts";
import type { LouverDatabase } from "#db/louver-database.ts";
import { migrateSqlite } from "#db/migrate.ts";
import { migrations } from "#db/migrations/sqlite.gen.ts";

import { rowsOfFirstRelease } from "./first-release.ts";

const isInFirstRelease = (_: string, name: string) => name < "20261224";

const rows: Record.ReadonlyRecord<
  string,
  Record.ReadonlyRecord<string, unknown>
> = rowsOfFirstRelease;

const keptRows = Record.remove(rows, "louver_audit_events");

const readColumnsOfFirstRelease = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;

  return yield* Effect.all(
    Record.map(keptRows, (row, table) => {
      const columns = Arr.map(Record.keys(row), (name) => sql`${sql(name)}`);

      return sql`SELECT ${sql.csv(columns)} FROM ${sql(table)}`;
    }),
    { concurrency: 1 }
  );
});

const readWithLouver = Effect.gen(function* () {
  const db = yield* Database;

  const flags = yield* db
    .select({
      maintainerId: db.tables.flags.maintainerId,
      tags: db.tables.flags.tags,
    })
    .from(db.tables.flags);

  const events = yield* db
    .select()
    .from(db.tables.auditEvents)
    .orderBy(db.tables.auditEvents.id);

  const decoded = yield* Effect.forEach(
    events,
    ({ event }) => Schema.decodeUnknownEffect(AuditEventSchema)(event),
    { concurrency: 1 }
  );

  const sql = yield* SqlClient.SqlClient;

  const left = yield* sql`SELECT id FROM louver_audit_events`;

  return {
    events: Arr.map(decoded, ({ _tag }) => _tag),
    left: left.length,
    subjects: Arr.map(events, ({ subject }) => subject),
    flags,
  };
});

/** Fills a database of the first release, starts the present Louver on it, and compares the rows. */
export const keepsRowsOfFirstRelease = Effect.fnUntraced(function* <E, R>(
  start: Layer.Layer<LouverDatabase, E, R>
) {
  const sql = yield* SqlClient.SqlClient;

  yield* migrateSqlite(sql, Record.filter(migrations, isInFirstRelease));

  yield* Effect.forEach(
    Record.toEntries(rows),
    ([table, row]) => sql`INSERT INTO ${sql(table)} ${sql.insert(row)}`,
    { concurrency: 1, discard: true }
  );

  const read = yield* Effect.provide(readWithLouver, start, { local: true });
  const kept = yield* readColumnsOfFirstRelease;

  assert.deepEqual(
    Record.map(kept, (found) => Arr.map(found, (row) => Record.toEntries(row))),
    Record.map(keptRows, (row) => [Record.toEntries(row)])
  );

  assert.deepEqual(read, {
    events: ["flagConfig.saved"],
    flags: [{ maintainerId: null, tags: [] }],
    left: 0,
    subjects: ["flag"],
  });
});
