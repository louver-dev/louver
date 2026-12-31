import * as PgClient from "@effect/sql-pg/PgClient";
import { assert, layer as withLayer } from "@effect/vitest";
import { ChangeSignal } from "@louver/db/change-signal";
import { Database } from "@louver/db/database";
import { layer, layerFromUrl } from "@louver/db/postgres";
import * as Cause from "effect/Cause";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Fiber from "effect/Fiber";
import * as Layer from "effect/Layer";
import * as Queue from "effect/Queue";
import * as Record from "effect/Record";
import * as Stream from "effect/Stream";
import * as Str from "effect/String";

import { migratePostgres } from "#db/migrate.ts";
import { migrations } from "#db/migrations/postgres.gen.ts";
import { bumpVersion, createFlag, readVersion } from "#test/scenarios/flag.ts";
import { startsTogetherAndAgain } from "#test/scenarios/starts.ts";
import {
  keepsRowsOfFirstRelease,
  postgresRows,
} from "#test/scenarios/upgrade.ts";
import { PostgresDatabase } from "#test/setup/postgres-database.ts";

import { scenarios } from "./scenarios.ts";

const HostClient = Layer.unwrap(
  Effect.gen(function* () {
    const { execute, name, urlOf } = yield* PostgresDatabase.make;

    yield* execute(`CREATE ROLE "${name}" LOGIN`);

    yield* execute(`CREATE SCHEMA app AUTHORIZATION "${name}"`);

    return PgClient.layer({
      startupParameters: {
        default_transaction_isolation: "repeatable read",
        search_path: "app",
      },
      transformQueryNames: Str.camelToSnake,
      transformResultNames: Str.snakeToCamel,
      url: urlOf(name),
    });
  })
);

const EmbeddedDatabase = layer.pipe(Layer.provideMerge(HostClient));

withLayer(EmbeddedDatabase, {
  excludeTestServices: true,
  timeout: "2 minutes",
})("Postgres", (it) => {
  it.effect.each(Record.toEntries(scenarios))("%s", ([, scenario]) => scenario);

  it.effect("creates only its own tables in the schema of the host", () =>
    Effect.gen(function* () {
      const sql = yield* PgClient.PgClient;

      const tables = yield* sql`
          SELECT DISTINCT schemaname, left(tablename, 7)
          FROM pg_tables
          WHERE schemaname NOT IN ('pg_catalog', 'information_schema')
        `.values;

      assert.deepStrictEqual(tables, [["app", "louver_"]]);
    })
  );

  it.effect("joins a transaction of the host", () =>
    Effect.gen(function* () {
      const sql = yield* PgClient.PgClient;
      const db = yield* Database;
      const flag = yield* createFlag;

      yield* db
        .transaction(bumpVersion(flag, 2))
        .pipe(
          Effect.andThen(Effect.fail("failed")),
          sql.withTransaction,
          Effect.ignore
        );

      const versionAfterRollback = yield* readVersion(flag);

      assert.strictEqual(versionAfterRollback, 1);
    })
  );

  it.effect("keeps the isolation level of the host after a commit", () =>
    Effect.gen(function* () {
      const sql = yield* PgClient.PgClient;
      const db = yield* Database;
      const level = yield* Deferred.make<unknown>();

      const readLevel = sql`SHOW transaction_isolation`.values.pipe(
        sql.withTransaction,
        Effect.orDie,
        Effect.flatMap((rows) => Deferred.succeed(level, rows)),
        Effect.asVoid
      );

      yield* db.transaction(db.afterCommit(readLevel));

      const levelAfterCommit = yield* Deferred.await(level);

      assert.deepStrictEqual(levelAfterCommit, [["repeatable read"]]);
    })
  );

  it.effect("the time limit ends the wait for a locked row", () =>
    Effect.gen(function* () {
      const db = yield* Database;
      const flag = yield* createFlag;
      const locked = yield* Deferred.make();
      const release = yield* Deferred.make();

      const holder = yield* db
        .transaction(
          bumpVersion(flag, 2).pipe(
            Effect.andThen(Deferred.succeed(locked, undefined)),
            Effect.andThen(Deferred.await(release))
          )
        )
        .pipe(Effect.forkChild);

      yield* Deferred.await(locked);

      const exit = yield* db
        .transaction(bumpVersion(flag, 3), {
          timeLimit: "200 millis",
        })
        .pipe(Effect.exit);

      yield* Deferred.succeed(release, undefined);

      yield* Fiber.join(holder);

      assert.isTrue(Exit.isFailure(exit) && Cause.hasDies(exit.cause));

      const versionOfHolder = yield* readVersion(flag);

      assert.strictEqual(versionOfHolder, 2);
    })
  );

  it.effect("starts together and again on its data", () =>
    Effect.gen(function* () {
      const { execute, name, url } = yield* PostgresDatabase.make;

      yield* execute(
        `ALTER DATABASE "${name}" SET default_transaction_isolation = 'repeatable read'`
      );

      yield* layerFromUrl(url).pipe(startsTogetherAndAgain);
    })
  );

  it.effect("starts on a database of the first release", () =>
    Effect.gen(function* () {
      const { url } = yield* PostgresDatabase.make;

      yield* keepsRowsOfFirstRelease({
        migrate: migratePostgres,
        rows: postgresRows,
        start: layerFromUrl(url),
        migrations,
      }).pipe(Effect.provide(PgClient.layer({ url }), { local: true }));
    })
  );

  it.effect("a change reaches the listeners of every process", () =>
    Effect.gen(function* () {
      const { url } = yield* PostgresDatabase.make;
      const start = layerFromUrl(url);

      const flag = yield* Effect.provide(createFlag, start, { local: true });
      const versions = yield* Queue.unbounded<number | undefined>();

      yield* Effect.flatMap(ChangeSignal, ({ changes }) =>
        changes(flag.environment).pipe(
          Stream.mapEffect(() => readVersion(flag)),
          Stream.runForEach((version) => Queue.offer(versions, version))
        )
      ).pipe(Effect.provide(start, { local: true }), Effect.forkScoped);

      yield* Queue.take(versions);

      yield* Effect.gen(function* () {
        const { announce } = yield* ChangeSignal;
        const db = yield* Database;

        yield* db.transaction(
          Effect.andThen(bumpVersion(flag, 2), announce([flag.environment]))
        );
      }).pipe(Effect.provide(start, { local: true }));

      yield* Queue.take(versions).pipe(
        Effect.repeat({ until: (version) => version === 2 }),
        Effect.timeout("10 seconds")
      );
    })
  );

  it.effect("a change right after a reconnect is heard", () =>
    Effect.gen(function* () {
      const { execute, url } = yield* PostgresDatabase.make;

      const SlowToConnect = PgClient.layer({
        onAcquire: Effect.sleep("500 millis"),
        url,
      });

      yield* Effect.gen(function* () {
        const { announce } = yield* ChangeSignal;
        const { environment } = yield* createFlag;
        const signals = yield* Queue.unbounded<undefined>();
        const hear = () => Queue.offer(signals, undefined);

        yield* Effect.flatMap(ChangeSignal, ({ changes }) =>
          Stream.runForEach(changes(environment), hear)
        ).pipe(
          Effect.provide(layer.pipe(Layer.provide(SlowToConnect)), {
            local: true,
          }),
          Effect.forkScoped
        );

        yield* Queue.take(signals);

        yield* announce([environment]).pipe(
          Effect.andThen(Effect.sleep("100 millis")),
          Effect.andThen(Queue.size(signals)),
          Effect.repeat({ until: (size) => size > 0 })
        );

        yield* execute(
          "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = current_database() AND query LIKE 'LISTEN%'"
        );

        yield* Queue.clear(signals);

        yield* Queue.take(signals);

        yield* announce([environment]);

        yield* Queue.take(signals).pipe(Effect.timeout("10 seconds"));
      }).pipe(Effect.provide(layerFromUrl(url), { local: true }));
    })
  );

  it.effect("a client with a single connection still works", () =>
    Effect.gen(function* () {
      const { url } = yield* PostgresDatabase.make;
      const SingleConnection = PgClient.layer({ maxConnections: 1, url });

      const flag = yield* createFlag.pipe(
        Effect.provide(layer.pipe(Layer.provide(SingleConnection)), {
          local: true,
        }),
        Effect.timeout("10 seconds")
      );

      assert.isString(flag.environment);
    })
  );

  it.effect("a failing migration leaves the database as it was", () =>
    Effect.gen(function* () {
      const sql = yield* PgClient.PgClient;

      const error = yield* migratePostgres(sql, {
        "1_good": "CREATE TABLE louver_good (id text)",
        "2_bad": "CREATE TABLE louver_good (id text)",
      }).pipe(Effect.flip);

      const left = yield* sql`
          SELECT tablename FROM pg_tables WHERE tablename = 'louver_good'
          UNION ALL
          SELECT name FROM louver_migrations WHERE name LIKE '%good'
        `.values;

      assert.include(error.message, "2_bad");

      assert.deepStrictEqual(left, []);
    })
  );
});
