import { assert, vi } from "@effect/vitest";
import { ChangeSignal } from "@louver/db/change-signal";
import { Database } from "@louver/db/database";
import { Flags } from "@louver/server/flags";
import { Rulesets } from "@louver/server/rulesets";
import * as Arr from "effect/Array";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Layer from "effect/Layer";
import * as Num from "effect/Number";
import * as Queue from "effect/Queue";
import * as Ref from "effect/Ref";
import * as Stream from "effect/Stream";
import * as TestClock from "effect/testing/TestClock";

import { onSqlite } from "../setup/databases.ts";
import { Services, createShop, serving } from "../setup/shop.ts";
import { versionsOf } from "../setup/versions.ts";

onSqlite(Services, (it) => {
  it.effect("a stuck reader holds up nobody and costs no extra query", () =>
    Effect.gen(function* () {
      const flags = yield* Flags;
      const { inProduction } = yield* createShop;
      const { environmentId } = inProduction;
      const database = { ...(yield* Database) };
      const reads = vi.spyOn(database, "snapshot");

      yield* Effect.gen(function* () {
        const { changes } = yield* Rulesets;
        const ruleset = changes(environmentId);

        yield* ruleset.pipe(
          Stream.runForEach(() => Effect.never),
          Effect.forkScoped
        );

        const readToTheEnd = ruleset.pipe(
          Stream.takeUntil(({ version }) => version === 12),
          Stream.runDrain
        );

        const readers = yield* readToTheEnd.pipe(
          Effect.forkScoped,
          Effect.replicateEffect(20)
        );

        yield* Effect.forEach(
          Arr.range(0, 9),
          (expectedRevision) =>
            flags.saveConfig({
              ...inProduction,
              config: serving("on"),
              expectedRevision,
            }),
          { concurrency: 1 }
        );

        yield* Fiber.joinAll(readers).pipe(Effect.timeout("10 seconds"));

        yield* readToTheEnd.pipe(Effect.timeout("10 seconds"));
      }).pipe(
        Effect.provide(
          Rulesets.layer.pipe(Layer.provide(Layer.succeed(Database, database))),
          {
            local: true,
          }
        )
      );

      assert.isAtMost(reads.mock.calls.length, 15);
    })
  );

  it.effect("a change of another environment costs no query", () =>
    Effect.gen(function* () {
      const flags = yield* Flags;
      const { inProduction, inStaging } = yield* createShop;
      const database = { ...(yield* Database) };
      const reads = vi.spyOn(database, "snapshot");

      yield* Effect.gen(function* () {
        const production = yield* versionsOf(inProduction.environmentId);
        const staging = yield* versionsOf(inStaging.environmentId);

        yield* Queue.take(production);

        yield* Queue.take(staging);

        yield* flags.saveConfig({
          ...inStaging,
          config: serving("beta"),
          expectedRevision: 0,
        });

        yield* Queue.take(staging);
      }).pipe(
        Effect.provide(
          Rulesets.layer.pipe(Layer.provide(Layer.succeed(Database, database))),
          { local: true }
        )
      );

      assert.strictEqual(reads.mock.calls.length, 3);
    })
  );

  it.effect("while nothing changes, a look costs one query", () =>
    Effect.gen(function* () {
      const { inProduction } = yield* createShop;
      const database = { ...(yield* Database) };
      const queries = vi.spyOn(database, "select");
      const looks = vi.spyOn(database, "snapshot");

      yield* Effect.gen(function* () {
        const versions = yield* versionsOf(inProduction.environmentId);

        yield* Queue.take(versions);

        queries.mockClear();

        looks.mockClear();

        yield* TestClock.adjust("5 minutes");
      }).pipe(
        Effect.provide(
          Rulesets.layer.pipe(Layer.provide(Layer.succeed(Database, database))),
          { local: true }
        )
      );

      assert.deepStrictEqual(
        [looks.mock.calls.length, queries.mock.calls.length],
        [10, 10]
      );
    }).pipe(Effect.provide(TestClock.layer()))
  );

  it.effect("nothing reads after the last reader left", () =>
    Effect.gen(function* () {
      const { inProduction } = yield* createShop;
      const database = { ...(yield* Database) };
      const reads = vi.spyOn(database, "snapshot");

      yield* Effect.gen(function* () {
        const { changes } = yield* Rulesets;

        yield* Stream.runHead(changes(inProduction.environmentId));

        yield* TestClock.adjust("5 minutes");
      }).pipe(
        Effect.provide(
          Rulesets.layer.pipe(Layer.provide(Layer.succeed(Database, database))),
          { local: true }
        )
      );

      assert.strictEqual(reads.mock.calls.length, 1);
    }).pipe(Effect.provide(TestClock.layer()))
  );

  it.effect("readers share a watch while the one before still closes", () =>
    Effect.gen(function* () {
      const { inProduction } = yield* createShop;
      const watches = yield* Ref.make(0);
      const closing = yield* Deferred.make();
      const closed = yield* Deferred.make();

      const slowToClose = Layer.succeed(ChangeSignal, {
        announce: () => Effect.void,
        changes: () =>
          watches.pipe(
            Ref.update(Num.increment),
            Stream.fromEffect,
            Stream.concat(Stream.never),
            Stream.ensuring(
              Effect.andThen(
                Deferred.succeed(closing, undefined),
                Deferred.await(closed)
              )
            )
          ),
      });

      yield* Effect.gen(function* () {
        const { changes } = yield* Rulesets;
        const rulesets = changes(inProduction.environmentId);

        const leaving = yield* rulesets.pipe(
          Stream.take(1),
          Stream.runDrain,
          Effect.forkScoped
        );

        yield* Deferred.await(closing);

        const versions = yield* versionsOf(inProduction.environmentId);

        yield* Queue.take(versions);

        yield* Deferred.succeed(closed, undefined);

        yield* Fiber.join(leaving);

        yield* rulesets.pipe(Stream.take(1), Stream.runDrain);
      }).pipe(
        Effect.provide(Rulesets.layer.pipe(Layer.provide(slowToClose)), {
          local: true,
        })
      );

      const watchCount = yield* Ref.get(watches);

      assert.strictEqual(watchCount, 2);
    })
  );
});
