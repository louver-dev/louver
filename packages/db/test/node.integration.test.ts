import { NodeServices } from "@effect/platform-node";
import * as SqliteClient from "@effect/sql-sqlite-node/SqliteClient";
import { assert, layer as withLayer } from "@effect/vitest";
import { Database } from "@louver/db/database";
import { layer, layerFromFile } from "@louver/db/node";
import {
  Deferred,
  Effect,
  Array as EffectArray,
  String as EffectString,
  Exit,
  Fiber,
  FileSystem,
  Layer,
  Path,
} from "effect";
import { SqlClient } from "effect/sql/SqlClient";
import { TestClock } from "effect/testing";

import { migrateSqlite } from "#db/migrate.ts";

import { scenarios } from "./setup/scenarios.ts";
import { first, sqliteMigrations } from "./setup/sqlite-migrations.ts";
import { startsTogetherAndAgain } from "./setup/starts.ts";

const temporaryFile = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;

  return path.join(yield* fs.makeTempDirectoryScoped(), "louver.sqlite");
});

const HostClient = Layer.unwrap(
  Effect.map(temporaryFile, (filename) =>
    SqliteClient.layer({
      transformQueryNames: EffectString.camelToSnake,
      transformResultNames: EffectString.snakeToCamel,
      filename,
    })
  )
);

const EmbeddedDatabase = layer.pipe(
  Layer.provideMerge(HostClient),
  Layer.provideMerge(NodeServices.layer)
);

withLayer(EmbeddedDatabase, { excludeTestServices: true })("Node", (it) => {
  it.effect.each(Object.entries(scenarios))("%s", ([, scenario]) => scenario);

  it.effect.each(Object.entries(sqliteMigrations))("%s", ([, scenario]) =>
    Effect.provide(scenario, SqliteClient.layer({ filename: ":memory:" }), {
      local: true,
    })
  );

  it.effect("transactions of the host keep their foreign keys meanwhile", () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient;
      const users = EffectArray.range(1, 30);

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

      assert.deepStrictEqual(yield* sql`SELECT * FROM posts`, []);
    }).pipe(
      Effect.provide(SqliteClient.layer({ filename: ":memory:" }), {
        local: true,
      })
    )
  );

  it.effect("starts together and again on its data", () =>
    Effect.gen(function* () {
      const filename = yield* temporaryFile;

      yield* startsTogetherAndAgain(layerFromFile(filename));
    })
  );

  it.effect("starts with many migrations wait for each other", () =>
    Effect.gen(function* () {
      const filename = yield* temporaryFile;

      const migrations = Object.fromEntries(
        Array.from({ length: 200 }, (_, index) => [
          `${index}_table`,
          `CREATE TABLE louver_${index} (id text)`,
        ])
      );

      const start = Effect.flatMap(SqlClient, (sql) =>
        migrateSqlite(sql, migrations)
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
        const { transaction } = yield* Database;
        const isRunning = yield* Deferred.make();

        const fiber = yield* transaction(
          Effect.andThen(Deferred.succeed(isRunning, undefined), Effect.never)
        ).pipe(Effect.exit, Effect.forkChild);

        yield* Deferred.await(isRunning);
        yield* TestClock.adjust("10 seconds");

        const exit = yield* Fiber.join(fiber);

        assert.isTrue(Exit.isFailure(exit));
      }).pipe(Effect.provide(TestClock.layer()))
  );

  it.effect("a nested transaction may run as long as the outer one", () =>
    Effect.gen(function* () {
      const { transaction } = yield* Database;
      const isRunning = yield* Deferred.make();

      const work = Deferred.succeed(isRunning, undefined).pipe(
        Effect.andThen(Effect.sleep("11 seconds"))
      );

      const fiber = yield* transaction(transaction(work), {
        timeLimit: "15 seconds",
      }).pipe(Effect.forkChild);

      yield* Deferred.await(isRunning);
      yield* TestClock.adjust("12 seconds");
      yield* Fiber.join(fiber);
    }).pipe(Effect.provide(TestClock.layer()))
  );
});
