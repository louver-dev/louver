import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Semaphore from "effect/Semaphore";
import * as Migrator from "effect/sql/Migrator";
import * as SqlClient from "effect/sql/SqlClient";

export type Migrations = Readonly<Record<string, string>>;

const apply = Effect.fnUntraced(function* (
  sql: SqlClient.SqlClient,
  name: string,
  migration: string
) {
  yield* Effect.forEach(
    migration.split("--> statement-breakpoint"),
    (statement) => sql.unsafe(statement),
    { concurrency: 1, discard: true }
  );

  const appliedAt = DateTime.formatIso(yield* DateTime.now);
  yield* sql`INSERT INTO louver_migrations (name, applied_at) VALUES (${name}, ${appliedAt})`;
});

const findPending = Effect.fnUntraced(function* (
  sql: SqlClient.SqlClient,
  migrations: Migrations
) {
  yield* sql`CREATE TABLE IF NOT EXISTS louver_migrations (name text PRIMARY KEY, applied_at text NOT NULL)`;

  const applied = yield* sql`SELECT name FROM louver_migrations`.values;
  const names = new Set(applied.flat());

  return Object.entries(migrations).filter(([name]) => !names.has(name));
});

const applyAll = (
  sql: SqlClient.SqlClient,
  pending: Effect.Success<ReturnType<typeof findPending>>
) =>
  Effect.forEach(
    pending,
    ([name, migration]) =>
      Effect.mapError(
        apply(sql, name, migration),
        (cause) =>
          new Migrator.MigrationError({
            cause,
            kind: "Failed",
            message: `Migration ${name} failed`,
          })
      ),
    { concurrency: 1, discard: true }
  );

const applyPending = (sql: SqlClient.SqlClient, migrations: Migrations) =>
  Effect.flatMap(findPending(sql, migrations), (pending) =>
    applyAll(sql, pending)
  );

const requireForeignKeys = Effect.fnUntraced(function* (
  sql: SqlClient.SqlClient,
  expected: 0 | 1
) {
  const [row] = yield* sql`PRAGMA foreign_keys`.values;

  return yield* row?.[0] === expected
    ? Effect.void
    : new Migrator.MigrationError({
        kind: "BadState",
        message: `SQLite ignored PRAGMA foreign_keys=${expected}`,
      });
});

const enableForeignKeys = (sql: SqlClient.SqlClient) =>
  sql`PRAGMA foreign_keys=1`.pipe(Effect.andThen(requireForeignKeys(sql, 1)));

const rejectOrphans = Effect.fnUntraced(function* (sql: SqlClient.SqlClient) {
  const children = yield* sql`
    SELECT DISTINCT tables.name
    FROM sqlite_schema AS tables, pragma_foreign_key_list(tables.name) AS keys
    WHERE tables.type = 'table' AND keys."table" GLOB 'louver_*'
  `.values;

  const tablesWithOrphans = yield* Effect.filter(
    children.flat().map(String),
    (table) =>
      Effect.map(
        sql`SELECT 1 FROM pragma_foreign_key_check(${table}) WHERE parent GLOB 'louver_*' LIMIT 1`
          .values,
        (orphans) => orphans.length > 0
      ),
    { concurrency: 1 }
  );

  return yield* tablesWithOrphans.length === 0
    ? Effect.void
    : new Migrator.MigrationError({
        kind: "BadState",
        message: `Migrations left rows without a parent in ${tablesWithOrphans.join(", ")}`,
      });
});

const rebuildsTable = (migration: string) =>
  migration.includes("PRAGMA foreign_keys=OFF");

const migrateConnection = Effect.fnUntraced(function* (
  sql: SqlClient.SqlClient,
  migrations: Migrations
) {
  const hasRebuild = yield* findPending(sql, migrations).pipe(
    Effect.flatMap((pending) =>
      pending.some(([, migration]) => rebuildsTable(migration))
        ? Effect.succeed(true)
        : Effect.as(applyAll(sql, pending), false)
    ),
    sql.withTransaction
  );

  if (!hasRebuild) {
    return yield* enableForeignKeys(sql);
  }

  return yield* Effect.acquireUseRelease(
    sql`PRAGMA foreign_keys=0`,
    () =>
      requireForeignKeys(sql, 0).pipe(
        Effect.andThen(applyPending(sql, migrations)),
        Effect.andThen(rejectOrphans(sql)),
        sql.withTransaction
      ),
    () => Effect.orDie(enableForeignKeys(sql))
  );
});

const thisProcess = {};
const locks = new WeakMap<WeakKey, Semaphore.Semaphore>();

const lockOf = (connection: WeakKey) => {
  const lock = locks.get(connection) ?? Semaphore.makeUnsafe(1);
  locks.set(connection, lock);

  return lock;
};

export const migrateSqlite = (
  sql: SqlClient.SqlClient,
  migrations: Migrations,
  connection: WeakKey = thisProcess
) => lockOf(connection).withPermit(migrateConnection(sql, migrations));

export const inReadCommitted =
  (sql: SqlClient.SqlClient) =>
  <A, E, R>(body: Effect.Effect<A, E, R>) =>
    Effect.flatMap(SqlClient.BeginTransaction, (beginOfHost) =>
      body.pipe(
        Effect.provideService(SqlClient.BeginTransaction, beginOfHost),
        sql.withTransaction,
        Effect.provideService(
          SqlClient.BeginTransaction,
          "BEGIN ISOLATION LEVEL READ COMMITTED"
        )
      )
    );

export const migratePostgres = (
  sql: SqlClient.SqlClient,
  migrations: Migrations
) =>
  sql`SELECT pg_advisory_xact_lock(hashtext('louver_migrations'))`.pipe(
    Effect.andThen(applyPending(sql, migrations)),
    inReadCommitted(sql)
  );
