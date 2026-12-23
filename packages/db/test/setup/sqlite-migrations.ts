import assert from "node:assert/strict";

import * as Effect from "effect/Effect";
import * as Record from "effect/Record";
import * as SqlClient from "effect/sql/SqlClient";

import { migrateSqlite } from "#db/migrate.ts";

export const first = {
  "1_first": `
    CREATE TABLE louver_parents (id text PRIMARY KEY);
    --> statement-breakpoint
    CREATE TABLE louver_children (
      parent_id text NOT NULL REFERENCES louver_parents(id) ON DELETE CASCADE
    );
    --> statement-breakpoint
    INSERT INTO louver_parents VALUES ('parent');
    --> statement-breakpoint
    INSERT INTO louver_children VALUES ('parent');
  `,
};

export const rebuildParents = `
  PRAGMA foreign_keys=OFF;
  --> statement-breakpoint
  CREATE TABLE __new_louver_parents (id text PRIMARY KEY, name text);
  --> statement-breakpoint
  INSERT INTO __new_louver_parents (id) SELECT id FROM louver_parents;
  --> statement-breakpoint
  DROP TABLE louver_parents;
  --> statement-breakpoint
  ALTER TABLE __new_louver_parents RENAME TO louver_parents;
  --> statement-breakpoint
  PRAGMA foreign_keys=ON;
`;

export const readState = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;

  const [foreignKeys] = yield* sql`PRAGMA foreign_keys`.values;
  const migrations = yield* sql`SELECT name FROM louver_migrations`.values;
  const children = yield* sql`SELECT parent_id FROM louver_children`.values;

  const columns =
    yield* sql`SELECT name FROM pragma_table_info('louver_parents')`.values;

  return {
    children: children.flat(),
    columns: columns.flat(),
    foreignKeys: foreignKeys?.[0],
    migrations: migrations.flat(),
  };
});

const afterFirst = {
  children: ["parent"],
  columns: ["id"],
  foreignKeys: 1,
  migrations: ["1_first"],
};

export const afterRebuild = {
  ...afterFirst,
  columns: ["id", "name"],
  migrations: ["1_first", "2_rebuild"],
};

const cases = {
  "a rebuilt table keeps the rows that point to it": Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;

    yield* migrateSqlite(sql, first);
    yield* migrateSqlite(sql, { ...first, "2_rebuild": rebuildParents });

    assert.deepEqual(yield* readState, afterRebuild);
  }),

  "a failing migration leaves the database as it was": Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    yield* migrateSqlite(sql, first);

    const error = yield* migrateSqlite(sql, {
      ...first,
      "2_rebuild": rebuildParents,
      "3_broken": "DROP TABLE missing",
    }).pipe(Effect.flip);

    assert.equal(error.message, "Migration 3_broken failed");
    assert.deepEqual(yield* readState, afterFirst);
  }),

  "a migration that loses a parent is undone": Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    yield* migrateSqlite(sql, first);

    const error = yield* migrateSqlite(sql, {
      ...first,
      "2_lossy":
        "PRAGMA foreign_keys=OFF; --> statement-breakpoint\nDELETE FROM louver_parents",
    }).pipe(Effect.flip);

    assert.equal(
      error.message,
      "Migrations left rows without a parent in louver_children"
    );
    assert.deepEqual(yield* readState, afterFirst);
  }),

  "a rebuild inside a transaction of the host stops before it loses rows":
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      yield* migrateSqlite(sql, first);

      const error = yield* migrateSqlite(sql, {
        ...first,
        "2_rebuild": rebuildParents,
      }).pipe(sql.withTransaction, Effect.flip);

      assert.equal(error.message, "SQLite ignored PRAGMA foreign_keys=0");
      assert.deepEqual(yield* readState, afterFirst);
    }),

  "broken foreign keys of the host do not stop a migration": Effect.gen(
    function* () {
      const sql = yield* SqlClient.SqlClient;

      yield* sql`PRAGMA foreign_keys=0`;
      yield* sql`CREATE TABLE users (id text PRIMARY KEY)`;
      yield* sql`CREATE TABLE posts (user_id text REFERENCES users(id))`;
      yield* sql`INSERT INTO posts VALUES ('missing')`;
      yield* sql`CREATE TABLE likes (post_id text REFERENCES posts(user_id))`;
      yield* migrateSqlite(sql, first);

      assert.deepEqual(yield* readState, afterFirst);
    }
  ),

  "a migration merged late still runs": Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;

    yield* migrateSqlite(sql, first);
    yield* migrateSqlite(sql, {
      "0_late": "CREATE TABLE louver_late (id text)",
      ...first,
    });

    const { migrations } = yield* readState;

    assert.deepEqual(new Set(migrations), new Set(["0_late", "1_first"]));
  }),
};

export const sqliteMigrations = Record.map(cases, Effect.orDie);
