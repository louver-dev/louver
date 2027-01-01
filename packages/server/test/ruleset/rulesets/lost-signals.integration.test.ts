import { assert, expect } from "@effect/vitest";
import { Database } from "@louver/db/database";
import { PostgresDatabase } from "@louver/db/test-postgres";
import { Flags } from "@louver/server/flags";
import { Rulesets } from "@louver/server/rulesets";
import { eq, sql } from "drizzle-orm";
import * as Effect from "effect/Effect";
import * as Fn from "effect/Function";
import * as Layer from "effect/Layer";
import * as Queue from "effect/Queue";
import * as Stream from "effect/Stream";
import * as TestClock from "effect/testing/TestClock";
import { createTrace } from "vitest-spock";

import { onPostgres, onSqlite } from "#test/setup/databases.ts";
import { loseSignals } from "#test/setup/lost-signals.ts";
import {
  Services,
  checkout,
  createShop,
  serveFirst,
  serving,
} from "#test/setup/shop.ts";
import { versionsOf } from "#test/setup/versions.ts";

const withoutSignals = Fn.flow(
  Effect.provide(Rulesets.layer.pipe(Layer.provide(loseSignals)), {
    local: true,
  }),
  Effect.provide(TestClock.layer())
);

const startReader = Effect.gen(function* () {
  const { inProduction } = yield* createShop;
  const versions = yield* versionsOf(inProduction.environmentId);

  return { first: yield* Queue.take(versions), inProduction, versions };
});

onPostgres(Services, (it) => {
  it.effect("a change without a connection follows the model", () =>
    Effect.gen(function* () {
      const flags = yield* Flags;
      const db = yield* Database;
      const { first, inProduction, versions } = yield* startReader;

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

      const disconnect = db
        .select({ pid: sql`pg_terminate_backend(pid)` })
        .from(sql`pg_stat_activity`)
        .where(sql`datname = current_database() AND query LIKE 'LISTEN%'`)
        .pipe(Effect.repeat({ until: ({ length }) => length > 0 }));

      yield* save(0);

      const second = yield* read;

      yield* disconnect;

      yield* save(1);

      const third = yield* read;

      const trace = createTrace({ served: 0, version: 0 })
        .step("read", { served: 0 })
        .step("commit", { version: 1 })
        .step("read", { served: second })
        .step("stop_listening", {})
        .step("commit", { version: 2 })
        .step("read", { served: third });

      yield* Effect.promise(() =>
        expect(trace).toConformTo("spec/change-signal.spock", {
          maxStutters: 0,
          model: "signal",
          requireActions: ["commit", "stop_listening", "read"],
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
        const db = yield* Database;
        const { environments, flags } = db.tables;
        const { inProduction } = yield* createShop;
        const isFlag = eq(flags.id, inProduction.flagId);

        yield* serveFirst(inProduction, "beta");

        const versions = yield* versionsOf(inProduction.environmentId);
        const first = yield* Queue.take(versions);

        yield* db
          .update(environments)
          .set({ versionId: "newer" })
          .where(eq(environments.id, inProduction.environmentId));

        yield* db
          .update(flags)
          .set({ variants: sql`'"a newer format"'` })
          .where(isFlag);

        yield* TestClock.adjust("2 minutes");

        const whileUnreadable = yield* Queue.size(versions);

        assert.strictEqual(whileUnreadable, 0);

        yield* db
          .update(flags)
          .set({ variants: checkout.variants })
          .where(isFlag);

        yield* TestClock.adjust("1 second");

        const afterRepair = yield* Queue.take(versions);

        assert.strictEqual(afterRepair, first);
      }).pipe(withoutSignals)
  );

  it.effect("a lost signal delays a change by 30 seconds at most", () =>
    Effect.gen(function* () {
      const { first, inProduction, versions } = yield* startReader;

      yield* TestClock.adjust("30 seconds");

      yield* serveFirst(inProduction, "beta");

      yield* TestClock.adjust("30 seconds");

      const delayed = yield* Queue.take(versions);

      assert.strictEqual(delayed, first + 1);
    }).pipe(withoutSignals)
  );

  it.effect(
    "other rules arrive even if a restored backup counts the same",
    () =>
      Effect.gen(function* () {
        const db = yield* Database;
        const { environments, flags } = db.tables;
        const { changes } = yield* Rulesets;
        const { flag, inProduction } = yield* createShop;

        const rules = yield* Stream.toQueue(
          changes(inProduction.environmentId),
          { capacity: "unbounded" }
        );

        const { version } = yield* Queue.take(rules);

        yield* db
          .update(flags)
          .set({ salt: "of the backup" })
          .where(eq(flags.id, inProduction.flagId));

        yield* db
          .update(environments)
          .set({ versionId: "of the backup" })
          .where(eq(environments.id, inProduction.environmentId));

        yield* TestClock.adjust("30 seconds");

        const restored = yield* Queue.take(rules);

        assert.deepStrictEqual(
          [restored.version, restored.flags[flag.key]?.salt],
          [version, "of the backup"]
        );
      }).pipe(withoutSignals)
  );

  it.effect(
    "a change arrives from a server that does not know version ids yet",
    () =>
      Effect.gen(function* () {
        const db = yield* Database;
        const { environments } = db.tables;
        const { first, inProduction, versions } = yield* startReader;

        yield* db
          .update(environments)
          .set({ version: first + 1 })
          .where(eq(environments.id, inProduction.environmentId));

        yield* TestClock.adjust("30 seconds");

        const fromOldServer = yield* Queue.take(versions);

        assert.strictEqual(fromOldServer, first + 1);
      }).pipe(withoutSignals)
  );
});
