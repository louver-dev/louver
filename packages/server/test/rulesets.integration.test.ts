import { assert, expect, vi } from "@effect/vitest";
import type { EnvironmentId } from "@louver/contracts/id";
import { EnvironmentIdSchema } from "@louver/contracts/id";
import { RulesetSchema } from "@louver/contracts/ruleset";
import { ChangeSignal } from "@louver/db/change-signal";
import { Database } from "@louver/db/database";
import { PostgresServer } from "@louver/db/test-postgres";
import { Environments } from "@louver/server/environments";
import { Flags } from "@louver/server/flags";
import { Projects } from "@louver/server/projects";
import { Rulesets } from "@louver/server/rulesets";
import { sql } from "drizzle-orm";
import * as EffectArray from "effect/Array";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Layer from "effect/Layer";
import * as Num from "effect/Number";
import * as Queue from "effect/Queue";
import * as Ref from "effect/Ref";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import * as TestClock from "effect/testing/TestClock";
import { createTrace } from "vitest-spock";

import { onEachDatabase, onPostgres, onSqlite } from "./setup/databases.ts";
import {
  Services,
  checkout,
  createProject,
  createShop,
  named,
  newId,
  outcomeOf,
  serving,
} from "./setup/shop.ts";

const { clientSide, variants } = checkout;

const decodeRuleset = Schema.decodeUnknownEffect(RulesetSchema, {
  onExcessProperty: "error",
});

const versionsOf = Effect.fnUntraced(function* (environmentId: EnvironmentId) {
  const { changes } = yield* Rulesets;
  const versions = yield* Queue.unbounded<number>();

  yield* changes(environmentId).pipe(
    Stream.runForEach(({ version }) => Queue.offer(versions, version)),
    Effect.forkScoped
  );

  return versions;
});

onEachDatabase(Services, (it) => {
  it.effect(
    "holds every flag of the project as its environment serves it",
    () =>
      Effect.gen(function* () {
        const flags = yield* Flags;
        const rulesets = yield* Rulesets;
        const { inProduction, inStaging, projectId } = yield* createShop;
        yield* createShop;

        const { id: searchId } = yield* flags.create({
          ...checkout,
          ...named("search"),
          projectId,
        });

        yield* flags.saveConfig({
          ...inStaging,
          config: serving("beta"),
          expectedRevision: 0,
          flagId: searchId,
        });
        yield* flags.saveConfig({
          ...inStaging,
          config: serving("off"),
          expectedRevision: 0,
        });
        yield* flags.saveConfig({
          ...inProduction,
          config: serving("on"),
          expectedRevision: 0,
        });
        yield* flags.saveConfig({
          ...inProduction,
          config: serving("beta"),
          expectedRevision: 1,
        });

        const ruleset = yield* rulesets.get(inProduction.environmentId);
        const { checkout: configured, search } = ruleset.flags;

        assert.deepStrictEqual(yield* decodeRuleset(ruleset), {
          flags: {
            checkout: {
              ...serving("beta"),
              salt: configured?.salt ?? "",
              clientSide,
              variants,
            },
            search: {
              ...serving("on"),
              on: false,
              salt: search?.salt ?? "",
              clientSide,
              variants,
            },
          },
          segments: {},
          version: 5,
        });
        assert.notStrictEqual(configured?.salt, search?.salt);

        const staging = yield* rulesets.get(inStaging.environmentId);

        assert.deepStrictEqual(
          [
            staging.flags["checkout"]?.fallthrough,
            staging.flags["search"]?.fallthrough,
          ],
          [serving("off").fallthrough, serving("beta").fallthrough]
        );
      })
  );

  it.effect("tells an empty environment from a missing one", () =>
    Effect.gen(function* () {
      const environments = yield* Environments;
      const rulesets = yield* Rulesets;
      const { id: projectId } = yield* createProject;

      const { id } = yield* environments.create({
        ...named("production"),
        projectId,
      });

      const missing = EnvironmentIdSchema.make(yield* newId);

      assert.deepStrictEqual(yield* rulesets.get(id), {
        flags: {},
        segments: {},
        version: 1,
      });
      assert.strictEqual(
        yield* outcomeOf(rulesets.get(missing)),
        "EnvironmentNotFound"
      );
    })
  );

  it.effect("the version always belongs to the configs next to it", () =>
    Effect.gen(function* () {
      const flags = yield* Flags;
      const rulesets = yield* Rulesets;
      const { inProduction } = yield* createShop;
      const { environmentId } = inProduction;
      const { version: before } = yield* rulesets.get(environmentId);

      const saveAgain = Effect.gen(function* () {
        const { revision } = yield* flags.getConfig(inProduction);

        yield* flags.saveConfig({
          ...inProduction,
          config: {
            ...serving("on"),
            targets: [
              {
                keys: EffectArray.makeBy(revision + 1, String),
                kind: "user",
                variant: "beta",
              },
            ],
          },
          expectedRevision: revision,
        });
      });

      const seen = yield* Ref.make<ReadonlySet<number>>(new Set());

      const read = Effect.gen(function* () {
        const { flags: served, version } = yield* rulesets.get(environmentId);
        const saves = served["checkout"]?.targets[0]?.keys.length ?? 0;

        assert.strictEqual(version, before + saves);

        return yield* Ref.updateAndGet(seen, (earlier) =>
          new Set(earlier).add(saves)
        );
      });

      yield* Effect.raceFirst(
        Effect.forever(saveAgain),
        Effect.repeat(read, { until: ({ size }) => size === 20 })
      );
    })
  );

  it.effect("follows an environment until it is deleted", () =>
    Effect.gen(function* () {
      const environments = yield* Environments;
      const flags = yield* Flags;
      const rulesets = yield* Rulesets;
      const { flag, inProduction, inStaging, projectId } = yield* createShop;
      const { environmentId } = inProduction;
      const save = { config: serving("beta"), expectedRevision: 0 };
      const seen = yield* Ref.make<readonly number[]>([]);

      const nextWrites = new Map<number, Effect.Effect<unknown, unknown>>([
        [
          2,
          Effect.andThen(
            flags.saveConfig({ ...inStaging, ...save }),
            flags.saveConfig({ ...inProduction, ...save })
          ),
        ],
        [3, flags.delete({ flagId: flag.id, projectId })],
        [4, environments.delete({ environmentId, projectId })],
      ]);

      const outcome = yield* rulesets.changes(environmentId).pipe(
        Stream.tap(({ version }) =>
          Ref.update(seen, (earlier) => [...earlier, version])
        ),
        Stream.runForEach(
          ({ version }) =>
            nextWrites.get(version)?.pipe(Effect.orDie) ?? Effect.void
        ),
        outcomeOf,
        Effect.timeout("10 seconds")
      );

      assert.strictEqual(outcome, "EnvironmentNotFound");
      assert.deepStrictEqual(yield* Ref.get(seen), [2, 3, 4]);
    })
  );

  it.effect("ends with the project of the environment", () =>
    Effect.gen(function* () {
      const projects = yield* Projects;
      const rulesets = yield* Rulesets;
      const { inProduction, projectId } = yield* createShop;

      const outcome = yield* rulesets.changes(inProduction.environmentId).pipe(
        Stream.runForEach(() => projects.delete(projectId)),
        outcomeOf,
        Effect.timeout("10 seconds")
      );

      assert.strictEqual(outcome, "EnvironmentNotFound");
    })
  );

  it.effect("a reader that starts in a transaction outlives it", () =>
    Effect.gen(function* () {
      const flags = yield* Flags;
      const { transaction } = yield* Database;
      const { inProduction } = yield* createShop;

      const versions = yield* transaction(
        versionsOf(inProduction.environmentId)
      );

      const first = yield* Queue.take(versions);

      yield* flags.saveConfig({
        ...inProduction,
        config: serving("beta"),
        expectedRevision: 0,
      });

      assert.strictEqual(
        yield* Effect.timeout(Queue.take(versions), "10 seconds"),
        first + 1
      );
    })
  );

  it.effect("a late reader never sees a deleted environment", () =>
    Effect.gen(function* () {
      const environments = yield* Environments;
      const { changes } = yield* Rulesets;
      const { inStaging, projectId } = yield* createShop;
      const { environmentId } = inStaging;
      const isStuck = yield* Deferred.make();

      yield* changes(environmentId).pipe(
        Stream.runForEach(() =>
          Effect.andThen(Deferred.succeed(isStuck, undefined), Effect.never)
        ),
        Effect.forkScoped
      );
      yield* Deferred.await(isStuck);

      const deletion = yield* changes(environmentId).pipe(
        Stream.runDrain,
        outcomeOf,
        Effect.forkScoped
      );

      yield* environments.delete({ environmentId, projectId });
      yield* Fiber.join(deletion).pipe(Effect.timeout("10 seconds"));

      assert.strictEqual(
        yield* changes(environmentId).pipe(
          Stream.runHead,
          outcomeOf,
          Effect.timeout("10 seconds")
        ),
        "EnvironmentNotFound"
      );
    })
  );

  it.effect("a slow reader skips to the newest", () =>
    Effect.gen(function* () {
      const flags = yield* Flags;
      const { changes } = yield* Rulesets;
      const { inProduction } = yield* createShop;
      const { environmentId } = inProduction;
      const isFast = yield* Deferred.make();
      const seen = yield* Queue.unbounded<number>();

      yield* changes(environmentId).pipe(
        Stream.runForEach(({ version }) =>
          Effect.andThen(Queue.offer(seen, version), Deferred.await(isFast))
        ),
        Effect.forkScoped
      );

      const first = yield* Queue.take(seen);
      const versions = yield* versionsOf(environmentId);
      yield* Queue.take(versions);

      yield* Effect.forEach(
        EffectArray.range(0, 4),
        (expectedRevision) =>
          flags
            .saveConfig({
              ...inProduction,
              config: serving("on"),
              expectedRevision,
            })
            .pipe(
              Effect.andThen(Queue.take(versions)),
              Effect.timeout("10 seconds")
            ),
        { concurrency: 1 }
      );
      yield* Deferred.succeed(isFast, undefined);

      assert.strictEqual(yield* Queue.take(seen), first + 5);
    })
  );

  it.effect("a stuck reader holds up nobody and costs no extra query", () =>
    Effect.gen(function* () {
      const flags = yield* Flags;
      const { inProduction } = yield* createShop;
      const { environmentId } = inProduction;
      const database = { ...(yield* Database) };
      const reads = vi.spyOn(database, "select");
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

        const readers = yield* Effect.replicateEffect(
          Effect.forkScoped(readToTheEnd),
          20
        );

        yield* Effect.forEach(
          EffectArray.range(0, 9),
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
});

onPostgres(Services, (it) => {
  it.effect(
    "holds the last revision however Postgres joins",
    () =>
      Effect.gen(function* () {
        const flags = yield* Flags;
        const rulesets = yield* Rulesets;
        const { execute } = yield* PostgresServer;
        const { inProduction, projectId } = yield* createShop;

        const others = yield* Effect.forEach(
          ["a", "b", "c", "d", "e", "f", "g"],
          (key) => flags.create({ ...checkout, ...named(key), projectId }),
          { concurrency: 1 }
        );

        const saves = EffectArray.cartesian(EffectArray.range(0, 20), [
          inProduction.flagId,
          ...others.map(({ id }) => id),
        ]);

        yield* Effect.forEach(
          saves,
          ([expectedRevision, flagId]) =>
            flags.saveConfig({
              ...inProduction,
              config: serving(expectedRevision === 20 ? "beta" : "on"),
              expectedRevision,
              flagId,
            }),
          { concurrency: 1 }
        );
        yield* execute("postgres", "ANALYZE");

        const ruleset = yield* rulesets.get(inProduction.environmentId);

        assert.deepStrictEqual(
          Object.values(ruleset.flags).map(({ fallthrough }) => fallthrough),
          EffectArray.makeBy(8, () => serving("beta").fallthrough)
        );
      }),
    30_000
  );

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
        .where(sql`query LIKE 'LISTEN%'`)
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
      const { execute } = yield* PostgresServer;
      const { inProduction } = yield* createShop;

      yield* execute(
        "postgres",
        "ALTER TABLE louver_environments RENAME TO away"
      );
      const versions = yield* versionsOf(inProduction.environmentId);
      yield* execute(
        "postgres",
        "ALTER TABLE away RENAME TO louver_environments"
      );

      assert.strictEqual(
        yield* Effect.timeout(Queue.take(versions), "10 seconds"),
        2
      );
    })
  );
});

const silentSignal = Layer.succeed(ChangeSignal, {
  announce: () => Effect.void,
  changes: () => Stream.make(undefined),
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

          yield* update(tables.flagRevisions).set({
            config: sql`'{"on":"a newer format"}'`,
          });
          yield* TestClock.adjust("2 minutes");
          yield* update(tables.flagRevisions).set({ config: serving("on") });
          yield* TestClock.adjust("1 second");

          assert.strictEqual(yield* Queue.take(versions), first);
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

        assert.strictEqual(yield* Queue.take(versions), first + 1);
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
          yield* TestClock.adjust("30 seconds");

          assert.strictEqual(yield* Queue.take(versions), first);
        }).pipe(
          Effect.provide(Rulesets.layer.pipe(Layer.provide(silentSignal)), {
            local: true,
          })
        );
      }).pipe(Effect.provide(TestClock.layer()))
  );

  it.effect("a change of another environment costs no query", () =>
    Effect.gen(function* () {
      const flags = yield* Flags;
      const { inProduction, inStaging } = yield* createShop;
      const database = { ...(yield* Database) };
      const reads = vi.spyOn(database, "select");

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

  it.effect("nothing reads after the last reader left", () =>
    Effect.gen(function* () {
      const { inProduction } = yield* createShop;
      const database = { ...(yield* Database) };
      const reads = vi.spyOn(database, "select");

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
          Stream.fromEffect(Ref.update(watches, Num.increment)).pipe(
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
        yield* Queue.take(yield* versionsOf(inProduction.environmentId));
        yield* Deferred.succeed(closed, undefined);
        yield* Fiber.join(leaving);
        yield* Stream.runDrain(Stream.take(rulesets, 1));
      }).pipe(
        Effect.provide(Rulesets.layer.pipe(Layer.provide(slowToClose)), {
          local: true,
        })
      );

      assert.strictEqual(yield* Ref.get(watches), 2);
    })
  );
});
