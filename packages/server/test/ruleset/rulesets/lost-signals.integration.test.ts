import { assert } from "@effect/vitest";
import { Database } from "@louver/db/database";
import { Rulesets } from "@louver/server/rulesets";
import { eq, sql } from "drizzle-orm";
import * as Effect from "effect/Effect";
import * as Fn from "effect/Function";
import * as Layer from "effect/Layer";
import * as Queue from "effect/Queue";
import * as Stream from "effect/Stream";
import * as TestClock from "effect/testing/TestClock";

import { onSqlite } from "#test/setup/databases.ts";
import { loseSignals } from "#test/setup/lost-signals.ts";
import {
  Services,
  checkout,
  createShop,
  serveFirst,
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
