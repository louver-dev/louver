import * as NodeServices from "@effect/platform-node/NodeServices";
import * as SqliteClient from "@effect/sql-sqlite-node/SqliteClient";
import { assert, layer as withLayer } from "@effect/vitest";
import { Database } from "@louver/db/database";
import { layer, layerFromFile } from "@louver/db/test-node";
import * as Arr from "effect/Array";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Fiber from "effect/Fiber";
import * as Layer from "effect/Layer";
import * as Record from "effect/Record";
import * as SqlClient from "effect/sql/SqlClient";
import * as Str from "effect/String";
import * as TestClock from "effect/testing/TestClock";

import { migrateSqlite } from "#db/migrate.ts";
import {
  checksNoFileWithoutWal,
  hearsOtherConnections,
} from "#test/scenarios/other-connections.ts";
import { startsTogetherAndAgain } from "#test/scenarios/starts.ts";
import { keepsRowsOfFirstRelease } from "#test/scenarios/upgrade.ts";
import { newFile } from "#test/setup/sqlite-file.ts";
import { first, sqliteMigrations } from "#test/setup/sqlite-migrations.ts";

import { scenarios } from "./scenarios.ts";

const HostClient = newFile.pipe(
  Effect.map((filename) =>
    SqliteClient.layer({
      transformQueryNames: Str.camelToSnake,
      transformResultNames: Str.snakeToCamel,
      filename,
    })
  ),
  Layer.unwrap
);

const EmbeddedDatabase = layer.pipe(
  Layer.provideMerge(HostClient),
  Layer.provideMerge(NodeServices.layer)
);

withLayer(EmbeddedDatabase, { excludeTestServices: true })("Node", (it) => {
  it.effect.each(Record.toEntries(scenarios))("%s", ([, scenario]) => scenario);

  it.effect.each(Record.toEntries(sqliteMigrations))("%s", ([, scenario]) =>
    Effect.provide(scenario, SqliteClient.layer({ filename: ":memory:" }), {
      local: true,
    })
  );

  it.effect("creates only tables that start with the name of Louver", () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;

      const prefixes = yield* sql`
          SELECT DISTINCT substr(name, 1, 7)
          FROM sqlite_schema
          WHERE type = 'table'
        `.values;

      assert.deepStrictEqual(prefixes, [["louver_"]]);
    })
  );

  it.effect("transactions of the host keep their foreign keys meanwhile", () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const users = Arr.range(1, 30);

      yield* sql`CREATE TABLE users (id integer PRIMARY KEY)`;

      yield* sql`CREATE TABLE posts (user_id integer REFERENCES users(id) ON DELETE CASCADE)`;

      yield* Effect.forEach(
        users,
        (id) => sql`INSERT INTO users VALUES (${id})`,
        { concurrency: 1 }
      );

      yield* sql`INSERT INTO posts SELECT id FROM users`;

      const deleteUsers = Effect.forEach(
        users,
        (id) =>
          sql`DELETE FROM users WHERE id = ${id}`.pipe(
            Effect.andThen(Effect.yieldNow),
            sql.withTransaction
          ),
        { concurrency: 3 }
      );

      yield* Effect.all([deleteUsers, migrateSqlite(sql, first)], {
        concurrency: "unbounded",
      });

      const remainingPosts = yield* sql`SELECT * FROM posts`;

      assert.deepStrictEqual(remainingPosts, []);
    }).pipe(
      Effect.provide(SqliteClient.layer({ filename: ":memory:" }), {
        local: true,
      })
    )
  );

  it.effect("starts together and again on its data", () =>
    Effect.gen(function* () {
      const filename = yield* newFile;

      yield* startsTogetherAndAgain(layerFromFile(filename));
    })
  );

  it.effect("hears commits of other connections, but not its own", () =>
    Effect.gen(function* () {
      const filename = yield* newFile;

      yield* hearsOtherConnections(layerFromFile(filename));
    })
  );

  it.effect("nobody else writes from the start of a transaction", () =>
    Effect.gen(function* () {
      const filename = yield* newFile;

      const { reason } = yield* Effect.gen(function* () {
        const db = yield* Database;
        const other = yield* SqlClient.SqlClient;
        const write = other`CREATE TABLE notes (id text)`;
        const refusal = yield* db.transaction(Effect.flip(write));

        yield* write;

        return refusal;
      }).pipe(
        Effect.provide(
          Layer.merge(
            layerFromFile(filename),
            SqliteClient.layer({ busyTimeout: "10 millis", filename })
          ),
          { local: true }
        )
      );

      assert.strictEqual(reason._tag, "LockTimeoutError");
    })
  );

  it.effect("does not check a file without WAL mode", () =>
    Effect.gen(function* () {
      const filename = yield* newFile;

      yield* checksNoFileWithoutWal(
        layer.pipe(
          Layer.provide(SqliteClient.layer({ disableWAL: true, filename }))
        )
      );
    })
  );

  it.effect("starts on a database of the first release", () =>
    Effect.gen(function* () {
      const filename = yield* newFile;

      yield* keepsRowsOfFirstRelease(layerFromFile(filename)).pipe(
        Effect.provide(SqliteClient.layer({ filename }), { local: true })
      );
    })
  );

  it.effect("starts with many migrations wait for each other", () =>
    Effect.gen(function* () {
      const filename = yield* newFile;

      const many = Record.fromEntries(
        Array.from({ length: 200 }, (_, index) => [
          `${index}_table`,
          `CREATE TABLE louver_${index} (id text)`,
        ])
      );

      const start = Effect.flatMap(SqlClient.SqlClient, (sql) =>
        migrateSqlite(sql, many)
      ).pipe(Effect.provide(SqliteClient.layer({ filename }), { local: true }));

      yield* Effect.all([start, start], {
        concurrency: "unbounded",
        discard: true,
      });
    })
  );

  it.effect(
    "a transaction ends after 10 seconds without a limit of its own",
    () =>
      Effect.gen(function* () {
        const db = yield* Database;
        const isRunning = yield* Deferred.make();

        const fiber = yield* Deferred.succeed(isRunning, undefined).pipe(
          Effect.andThen(Effect.never),
          db.transaction,
          Effect.exit,
          Effect.forkChild
        );

        yield* Deferred.await(isRunning);

        yield* TestClock.adjust("10 seconds");

        const exit = yield* Fiber.join(fiber);

        assert.isTrue(Exit.isFailure(exit));
      }).pipe(Effect.provide(TestClock.layer()))
  );

  it.effect("a nested transaction may run as long as the outer one", () =>
    Effect.gen(function* () {
      const db = yield* Database;
      const isRunning = yield* Deferred.make();

      const work = Deferred.succeed(isRunning, undefined).pipe(
        Effect.andThen(Effect.sleep("11 seconds"))
      );

      const fiber = yield* db
        .transaction(db.transaction(work), {
          timeLimit: "15 seconds",
        })
        .pipe(Effect.forkChild);

      yield* Deferred.await(isRunning);

      yield* TestClock.adjust("12 seconds");

      yield* Fiber.join(fiber);
    }).pipe(Effect.provide(TestClock.layer()))
  );
});
