import { NodeServices } from "@effect/platform-node";
import * as SqliteClient from "@effect/sql-sqlite-node/SqliteClient";
import { layer as withLayer } from "@effect/vitest";
import { Database } from "@louver/db/database";
import { layer, layerFromFile } from "@louver/db/node";
import {
  Deferred,
  Effect,
  String as EffectString,
  Fiber,
  FileSystem,
  Layer,
  Path,
} from "effect";
import { SqlClient } from "effect/sql/SqlClient";
import { TestClock } from "effect/testing";

import { migrateSqlite } from "#db/migrate.ts";

import { scenarios } from "./setup/scenarios.ts";
import { sqliteMigrations } from "./setup/sqlite-migrations.ts";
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
