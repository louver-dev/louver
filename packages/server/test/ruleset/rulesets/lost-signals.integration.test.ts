import { assert, expect } from "@effect/vitest";
import { ChangeSignal } from "@louver/db/change-signal";
import { Database } from "@louver/db/database";
import { PostgresDatabase } from "@louver/db/test-postgres";
import { Flags } from "@louver/server/flags";
import { Rulesets } from "@louver/server/rulesets";
import { sql } from "drizzle-orm";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Queue from "effect/Queue";
import * as Stream from "effect/Stream";
import * as TestClock from "effect/testing/TestClock";
import { createTrace } from "vitest-spock";

import { onPostgres, onSqlite } from "../../setup/databases.ts";
import { Services, createShop, serving } from "../../setup/shop.ts";
import { versionsOf } from "../../setup/versions.ts";

const silentSignal = Layer.succeed(ChangeSignal, {
  announce: () => Effect.void,
  changes: () => Stream.make(undefined),
});

onPostgres(Services, (it) => {
  it.effect("a change without a connection follows the model", () =>
    Effect.gen(function* () {
      const flags = yield* Flags;
      const { select } = yield* Database;
      const { inProduction } = yield* createShop;
      const versions = yield* versionsOf(inProduction.environmentId);
      const first = yield* Queue.take(versions);

      const save = (expectedRevision: number) =>
        flags.saveConfig({
          ...inProduction,
          config: serving("beta"),
          expectedRevision,
        });

      const read = Queue.take(versions).pipe(
        Effect.timeout("10 seconds"),
        Effect.map((version) => version - first)
      );

      const disconnect = select({ pid: sql`pg_terminate_backend(pid)` })
        .from(sql`pg_stat_activity`)
        .where(sql`datname = current_database() AND query LIKE 'LISTEN%'`)
        .pipe(Effect.repeat({ until: ({ length }) => length > 0 }));

      yield* save(0);

      const second = yield* read;

      yield* disconnect;

      yield* save(1);

      const third = yield* read;

      const trace = createTrace({ served: 0, version: 0 })
        .step("commit", { version: 1 })
        .step("read", { served: second })
        .step("disconnect", {})
        .step("commit", { version: 2 })
        .step("read", { served: third });

      yield* Effect.promise(() =>
        expect(trace).toConformTo("spec/change-signal.spock", {
          maxStutters: 0,
          model: "signal",
          requireActions: ["commit", "disconnect", "read"],
          requireFields: ["served", "version"],
        })
      );
    })
  );

  it.effect("a reader outlives a failing database", () =>
    Effect.gen(function* () {
      const { execute } = yield* PostgresDatabase;
      const { inProduction } = yield* createShop;

      yield* execute("ALTER TABLE louver_environments RENAME TO away");

      const versions = yield* versionsOf(inProduction.environmentId);

      yield* execute("ALTER TABLE away RENAME TO louver_environments");

      const firstVersion = yield* Effect.timeout(
        Queue.take(versions),
        "10 seconds"
      );

      assert.strictEqual(firstVersion, 2);
    })
  );
});

onSqlite(Services, (it) => {
  it.effect(
    "a reader waits as long as it takes for a row that it can read",
    () =>
      Effect.gen(function* () {
        const flags = yield* Flags;
        const { tables, update } = yield* Database;
        const { inProduction } = yield* createShop;

        yield* flags.saveConfig({
          ...inProduction,
          config: serving("beta"),
          expectedRevision: 0,
        });

        yield* Effect.gen(function* () {
          const versions = yield* versionsOf(inProduction.environmentId);
          const first = yield* Queue.take(versions);

          yield* update(tables.environments).set({ versionId: "newer" });

          yield* update(tables.flagRevisions).set({
            config: sql`'{"on":"a newer format"}'`,
          });

          yield* TestClock.adjust("2 minutes");

          yield* update(tables.flagRevisions).set({ config: serving("on") });

          yield* TestClock.adjust("1 second");

          const afterRepair = yield* Queue.take(versions);

          assert.strictEqual(afterRepair, first);
        }).pipe(
          Effect.provide(Rulesets.layer.pipe(Layer.provide(silentSignal)), {
            local: true,
          })
        );
      }).pipe(Effect.provide(TestClock.layer()))
  );

  it.effect("a lost signal delays a change by 30 seconds at most", () =>
    Effect.gen(function* () {
      const flags = yield* Flags;
      const { inProduction } = yield* createShop;

      yield* Effect.gen(function* () {
        const versions = yield* versionsOf(inProduction.environmentId);
        const first = yield* Queue.take(versions);

        yield* TestClock.adjust("30 seconds");

        yield* flags.saveConfig({
          ...inProduction,
          config: serving("beta"),
          expectedRevision: 0,
        });

        yield* TestClock.adjust("30 seconds");

        const delayed = yield* Queue.take(versions);

        assert.strictEqual(delayed, first + 1);
      }).pipe(
        Effect.provide(Rulesets.layer.pipe(Layer.provide(silentSignal)), {
          local: true,
        })
      );
    }).pipe(Effect.provide(TestClock.layer()))
  );

  it.effect(
    "other rules arrive even if a restored backup counts the same",
    () =>
      Effect.gen(function* () {
        const { tables, update } = yield* Database;
        const { inProduction } = yield* createShop;

        yield* Effect.gen(function* () {
          const versions = yield* versionsOf(inProduction.environmentId);
          const first = yield* Queue.take(versions);

          yield* update(tables.flags).set({ salt: "of the backup" });

          yield* update(tables.environments).set({
            versionId: "of the backup",
          });

          yield* TestClock.adjust("30 seconds");

          const restored = yield* Queue.take(versions);

          assert.strictEqual(restored, first);
        }).pipe(
          Effect.provide(Rulesets.layer.pipe(Layer.provide(silentSignal)), {
            local: true,
          })
        );
      }).pipe(Effect.provide(TestClock.layer()))
  );

  it.effect(
    "a change arrives from a server that does not know version ids yet",
    () =>
      Effect.gen(function* () {
        const { tables, update } = yield* Database;
        const { inProduction } = yield* createShop;

        yield* Effect.gen(function* () {
          const versions = yield* versionsOf(inProduction.environmentId);
          const first = yield* Queue.take(versions);

          yield* update(tables.environments).set({ version: first + 1 });

          yield* TestClock.adjust("30 seconds");

          const fromOldServer = yield* Queue.take(versions);

          assert.strictEqual(fromOldServer, first + 1);
        }).pipe(
          Effect.provide(Rulesets.layer.pipe(Layer.provide(silentSignal)), {
            local: true,
          })
        );
      }).pipe(Effect.provide(TestClock.layer()))
  );
});
