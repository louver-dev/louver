import * as PgClient from "@effect/sql-pg/PgClient";
import { assert, layer as withLayer } from "@effect/vitest";
import { Database } from "@louver/db/database";
import { layer, layerFromUrl } from "@louver/db/postgres";
import {
  Cause,
  Deferred,
  Effect,
  String as EffectString,
  Exit,
  Fiber,
  Layer,
} from "effect";

import { migratePostgres } from "#db/migrate.ts";

import { bumpVersion, createFlag, readVersion } from "./setup/flag.ts";
import { PostgresServer } from "./setup/postgres-server.ts";
import { scenarios } from "./setup/scenarios.ts";
import { startsTogetherAndAgain } from "./setup/starts.ts";

const asAdmin = (database: string, statement: string) =>
  Effect.gen(function* () {
    const urlOf = yield* PostgresServer;

    yield* Effect.flatMap(PgClient.PgClient, (sql) =>
      sql.unsafe(statement)
    ).pipe(
      Effect.provide(PgClient.layer({ url: urlOf("postgres", database) }))
    );
  });

const HostClient = Layer.unwrap(
  Effect.gen(function* () {
    const urlOf = yield* PostgresServer;

    yield* asAdmin("postgres", "CREATE DATABASE host");
    yield* asAdmin("host", "CREATE ROLE host LOGIN");
    yield* asAdmin("host", "CREATE SCHEMA app AUTHORIZATION host");

    return PgClient.layer({
      startupParameters: {
        default_transaction_isolation: "repeatable read",
        search_path: "app",
      },
      transformQueryNames: EffectString.camelToSnake,
      transformResultNames: EffectString.snakeToCamel,
      url: urlOf("host", "host"),
    });
  })
);

const EmbeddedDatabase = layer.pipe(
  Layer.provideMerge(HostClient),
  Layer.provideMerge(PostgresServer.layer)
);

withLayer(EmbeddedDatabase, {
  excludeTestServices: true,
  timeout: "2 minutes",
})("Postgres", (it) => {
  it.effect.each(Object.entries(scenarios))("%s", ([, scenario]) => scenario);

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
      const { transaction } = yield* Database;
      const flag = yield* createFlag;

      yield* transaction(bumpVersion(flag, 2)).pipe(
        Effect.andThen(Effect.fail("failed")),
        sql.withTransaction,
        Effect.ignore
      );

      assert.strictEqual(yield* readVersion(flag), 1);
    })
  );

  it.effect("keeps the isolation level of the host after a commit", () =>
    Effect.gen(function* () {
      const sql = yield* PgClient.PgClient;
      const { afterCommit, transaction } = yield* Database;
      const level = yield* Deferred.make<unknown>();

      const readLevel = sql`SHOW transaction_isolation`.values.pipe(
        sql.withTransaction,
        Effect.orDie,
        Effect.flatMap((rows) => Deferred.succeed(level, rows)),
        Effect.asVoid
      );

      yield* transaction(afterCommit(readLevel));

      assert.deepStrictEqual(yield* Deferred.await(level), [
        ["repeatable read"],
      ]);
    })
  );

  it.effect("the time limit ends the wait for a locked row", () =>
    Effect.gen(function* () {
      const { transaction } = yield* Database;
      const flag = yield* createFlag;
      const locked = yield* Deferred.make();
      const release = yield* Deferred.make();

      const holder = yield* transaction(
        bumpVersion(flag, 2).pipe(
          Effect.andThen(Deferred.succeed(locked, undefined)),
          Effect.andThen(Deferred.await(release))
        )
      ).pipe(Effect.forkChild);

      yield* Deferred.await(locked);

      const exit = yield* transaction(bumpVersion(flag, 3), {
        timeLimit: "200 millis",
      }).pipe(Effect.exit);

      yield* Deferred.succeed(release, undefined);
      yield* Fiber.join(holder);

      assert.isTrue(Exit.isFailure(exit) && Cause.hasDies(exit.cause));
      assert.strictEqual(yield* readVersion(flag), 2);
    })
  );

  it.effect("starts together and again on its data", () =>
    Effect.gen(function* () {
      const urlOf = yield* PostgresServer;
      yield* asAdmin("postgres", "CREATE DATABASE fresh");
      yield* asAdmin(
        "postgres",
        "ALTER DATABASE fresh SET default_transaction_isolation = 'repeatable read'"
      );

      yield* startsTogetherAndAgain(layerFromUrl(urlOf("postgres", "fresh")));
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
