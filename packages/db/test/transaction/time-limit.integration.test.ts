import * as PgClient from "@effect/sql-pg/PgClient";
import { assert, layer as withLayer } from "@effect/vitest";
import { Database } from "@louver/db/database";
import { layer, layerFromUrl } from "@louver/db/postgres";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Fiber from "effect/Fiber";
import * as Layer from "effect/Layer";
import * as Queue from "effect/Queue";
import * as TestClock from "effect/testing/TestClock";

import { bumpVersion, createFlag, readVersion } from "#test/scenarios/flag.ts";
import { PostgresDatabase } from "#test/setup/postgres-database.ts";
import { startQuietProxy } from "#test/setup/quiet-proxy.ts";

const HostClient = PostgresDatabase.make.pipe(
  Effect.map(({ url }) => PgClient.layer({ url })),
  Layer.unwrap
);

const withQuietProxy = <A, E, R>(
  test: (goQuiet: Effect.Effect<void>) => Effect.Effect<A, E, R>
) =>
  Effect.gen(function* () {
    const database = yield* PostgresDatabase.make;
    const { goQuiet, hangUp, url } = yield* startQuietProxy(database.url);

    return yield* test(goQuiet).pipe(
      Effect.ensuring(hangUp),
      Effect.provide(layerFromUrl(url), { local: true })
    );
  }).pipe(Effect.provide(TestClock.layer()));

withLayer(layer.pipe(Layer.provideMerge(HostClient)), {
  excludeTestServices: true,
  timeout: "2 minutes",
})("a Postgres server that does not answer", (it) => {
  it.effect("a query fails after a minute, and the next one works", () =>
    withQuietProxy((goQuiet) =>
      Effect.gen(function* () {
        const flag = yield* createFlag;

        yield* goQuiet;

        const query = yield* readVersion(flag).pipe(
          Effect.forkChild({ startImmediately: true })
        );

        yield* TestClock.adjust("59 seconds");

        assert.isUndefined(query.pollUnsafe());

        yield* TestClock.adjust("1 second");

        const exit = yield* Fiber.await(query);

        assert.isTrue(Exit.hasDies(exit));

        const version = yield* readVersion(flag);

        assert.strictEqual(version, 1);
      })
    )
  );

  it.effect("a save fails after a minute, and the next one works", () =>
    withQuietProxy((goQuiet) =>
      Effect.gen(function* () {
        const db = yield* Database;
        const flag = yield* createFlag;

        yield* goQuiet;

        const save = yield* db
          .transaction(bumpVersion(flag, 2))
          .pipe(Effect.forkChild({ startImmediately: true }));

        yield* TestClock.adjust("1 minute");

        const exit = yield* Fiber.await(save);

        assert.isTrue(Exit.hasDies(exit));

        yield* db.transaction(bumpVersion(flag, 3));

        const version = yield* readVersion(flag);

        assert.strictEqual(version, 3);
      })
    )
  );

  it.effect("a save without an answer to its commit fails, and runs once", () =>
    withQuietProxy((goQuiet) =>
      Effect.gen(function* () {
        const db = yield* Database;
        const flag = yield* createFlag;
        const runs = yield* Queue.unbounded<undefined>();

        const save = yield* bumpVersion(flag, 2).pipe(
          Effect.andThen(goQuiet),
          Effect.andThen(Queue.offer(runs, undefined)),
          db.transaction,
          Effect.forkChild
        );

        yield* Queue.take(runs);

        yield* TestClock.adjust("1 minute");

        const exit = yield* Fiber.await(save);

        assert.isTrue(Exit.hasDies(exit));

        const version = yield* readVersion(flag);
        const otherRuns = yield* Queue.size(runs);

        assert.strictEqual(version, 1);

        assert.strictEqual(otherRuns, 0);
      })
    )
  );

  it.effect("a reader who gives up does not wait for a commit", () =>
    withQuietProxy((goQuiet) =>
      Effect.gen(function* () {
        const db = yield* Database;
        const flag = yield* createFlag;
        const isRead = yield* Deferred.make();

        const reader = yield* readVersion(flag).pipe(
          Effect.andThen(goQuiet),
          Effect.andThen(Deferred.succeed(isRead, undefined)),
          db.snapshot,
          Effect.forkChild
        );

        yield* Deferred.await(isRead);

        const stopped = yield* Fiber.interrupt(reader).pipe(
          Effect.forkChild({ startImmediately: true })
        );

        yield* TestClock.adjust("10 seconds");

        yield* Fiber.join(stopped);

        const version = yield* readVersion(flag);

        assert.strictEqual(version, 1);
      })
    )
  );

  it.effect(
    "a query in a transaction of the host waits as long as the host",
    () =>
      Effect.gen(function* () {
        const sql = yield* PgClient.PgClient;
        const flag = yield* createFlag;
        const locked = yield* Deferred.make();
        const release = yield* Deferred.make();

        const holder = yield* bumpVersion(flag, 2).pipe(
          Effect.andThen(Deferred.succeed(locked, undefined)),
          Effect.andThen(Deferred.await(release)),
          sql.withTransaction,
          Effect.forkChild
        );

        yield* Deferred.await(locked);

        const isWaiting = yield* Deferred.make();

        const waiting = yield* Deferred.succeed(isWaiting, undefined).pipe(
          Effect.andThen(bumpVersion(flag, 3)),
          sql.withTransaction,
          Effect.forkChild
        );

        yield* Deferred.await(isWaiting);

        yield* TestClock.adjust("2 minutes");

        yield* Deferred.succeed(release, undefined);

        yield* Fiber.join(holder);

        yield* Fiber.join(waiting);

        const version = yield* readVersion(flag);

        assert.strictEqual(version, 3);
      }).pipe(Effect.provide(TestClock.layer()))
  );
});
