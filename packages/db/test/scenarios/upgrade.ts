import assert from "node:assert/strict";

import { AuditEventSchema } from "@louver/contracts/audit/event";
import * as Arr from "effect/Array";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import type * as Layer from "effect/Layer";
import * as Record from "effect/Record";
import * as Schema from "effect/Schema";
import * as SqlClient from "effect/sql/SqlClient";

import { Database } from "#db/database.ts";
import type { LouverDatabase } from "#db/louver-database.ts";
import type { Migrations } from "#db/migrate.ts";

import { rowsOfFirstRelease } from "./first-release.ts";

const createdAt = DateTime.makeUnsafe("2026-12-24T12:00:00Z");

/** The rows of the first release as SQLite stores them. */
export const sqliteRows = rowsOfFirstRelease({
  createdAt: DateTime.toEpochMillis(createdAt),
  yes: 1,
});

/** The rows of the first release as Postgres stores them. */
export const postgresRows = rowsOfFirstRelease({
  createdAt: DateTime.toDateUtc(createdAt),
  yes: true,
});

const isInFirstRelease = (_: string, name: string) => name < "20261224";

const { louver_audit_events: _oldEvents, ...keptTables } = sqliteRows;

const readRows = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;

  return yield* Effect.all(
    Record.map(keptTables, (_, table) => sql`SELECT * FROM ${sql(table)}`),
    { concurrency: 1 }
  );
});

const withoutVersionIds = Record.map(
  Arr.map(
    ({
      version_id: _versionId,
      ...row
    }: Record.ReadonlyRecord<string, unknown>) => row
  )
);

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
export const keepsRowsOfFirstRelease = Effect.fnUntraced(function* <
  E,
  R,
  E2,
  R2,
>({
  migrate,
  migrations,
  rows,
  start,
}: {
  readonly migrate: (
    sql: SqlClient.SqlClient,
    migrations: Migrations
  ) => Effect.Effect<unknown, E, R>;
  readonly migrations: Migrations;
  readonly rows: typeof postgresRows;
  readonly start: Layer.Layer<LouverDatabase, E2, R2>;
}) {
  const sql = yield* SqlClient.SqlClient;

  yield* migrate(sql, Record.filter(migrations, isInFirstRelease));

  yield* Effect.forEach(
    Record.toEntries<string, Record.ReadonlyRecord<string, unknown>>(rows),
    ([table, row]) => sql`INSERT INTO ${sql(table)} ${sql.insert(row)}`,
    { concurrency: 1, discard: true }
  );

  const { louver_flags: oldFlags, ...oldOthers } = yield* readRows;

  const read = yield* Effect.provide(readWithLouver, start, { local: true });
  const { louver_flags: flags, ...others } = yield* readRows;

  assert.deepEqual(withoutVersionIds(others), withoutVersionIds(oldOthers));

  assert.deepEqual(
    Arr.map(
      flags,
      ({ maintainer_id: _maintainer, tags: _tags, ...flag }) => flag
    ),
    Arr.map(oldFlags, (flag) => ({ ...flag }))
  );

  assert.deepEqual(read, {
    events: ["flagConfig.saved"],
    flags: [{ maintainerId: null, tags: [] }],
    left: 0,
    subjects: ["flag"],
  });
});
