import assert from "node:assert/strict";

import { EnvironmentIdSchema, ProjectIdSchema } from "@louver/contracts/id";
import { count, eq, sql } from "drizzle-orm";
import * as Cause from "effect/Cause";
import * as DateTime from "effect/DateTime";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Fiber from "effect/Fiber";
import * as EffectNumber from "effect/Number";
import * as Record from "effect/Record";
import * as Ref from "effect/Ref";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";

import { ChangeSignal } from "#db/change-signal.ts";
import type { Tables } from "#db/database.ts";
import { Database } from "#db/database.ts";
import type { LouverDatabase } from "#db/louver-database.ts";
import type { UniqueViolation } from "#db/unique-violation.ts";

import type { Flag } from "./flag.ts";
import {
  bumpVersion,
  config,
  createFlag,
  newId,
  production,
  readVersion,
  saveConfig,
} from "./flag.ts";

const epoch = DateTime.toDateUtc(DateTime.makeUnsafe(0));

const toJson = Schema.encodeEffect(Schema.fromJsonString(Schema.Unknown));

const isTaken = <A, R>(write: Effect.Effect<A, UniqueViolation, R>) =>
  write.pipe(
    Effect.as(false),
    Effect.catchTag("UniqueViolation", () => Effect.succeed(true))
  );

const keepsNothing = Effect.fnUntraced(function* <E>(
  end: (flag: Flag) => Effect.Effect<unknown, E, LouverDatabase>
) {
  const { afterCommit, transaction } = yield* Database;
  const flag = yield* createFlag;
  const signals = yield* Ref.make(0);
  const signal = afterCommit(Ref.update(signals, EffectNumber.increment));

  const exit = yield* transaction(
    Effect.gen(function* () {
      yield* bumpVersion(flag, 2);
      yield* signal;
      yield* transaction(Effect.andThen(bumpVersion(flag, 3), signal));
      yield* end(flag);
    }),
    { timeLimit: "200 millis" }
  ).pipe(Effect.exit);

  assert.ok(Exit.isFailure(exit));
  assert.equal(yield* readVersion(flag), 1);
  assert.equal(yield* Ref.get(signals), 0);

  yield* transaction(bumpVersion(flag, 4));
  assert.equal(yield* readVersion(flag), 4);

  return exit.cause;
});

const cases = {
  "a failure rolls back nested and outer writes": Effect.gen(function* () {
    const cause = yield* keepsNothing(() => Effect.fail("failed"));

    assert.equal(Cause.squash(cause), "failed");
  }),

  "a defect rolls back nested and outer writes": Effect.gen(function* () {
    const cause = yield* keepsNothing(() => Effect.die("broken"));

    assert.ok(Cause.hasDies(cause));
  }),

  "a self-interruption rolls back nested and outer writes": Effect.gen(
    function* () {
      const cause = yield* keepsNothing(() => Effect.interrupt);

      assert.ok(Cause.hasInterrupts(cause));
    }
  ),

  "the time limit rolls back nested and outer writes": Effect.gen(function* () {
    const cause = yield* keepsNothing(() => Effect.never);

    assert.ok(Cause.isTimeoutError(Cause.squash(cause)));
  }),

  "the time limit ends a transaction that waits for work outside of it":
    Effect.gen(function* () {
      const outside = yield* Effect.sleep("1 minute").pipe(Effect.forkChild);
      const cause = yield* keepsNothing(() => Fiber.join(outside));

      assert.ok(Cause.isTimeoutError(Cause.squash(cause)));
    }),

  "an interruption from outside rolls back": Effect.gen(function* () {
    const { transaction } = yield* Database;
    const flag = yield* createFlag;
    const written = yield* Deferred.make();

    const fiber = yield* transaction(
      bumpVersion(flag, 2).pipe(
        Effect.andThen(Deferred.succeed(written, undefined)),
        Effect.andThen(Effect.never)
      )
    ).pipe(Effect.forkChild);

    yield* Deferred.await(written);
    yield* Fiber.interrupt(fiber);

    assert.equal(yield* readVersion(flag), 1);
  }),

  "a caught nested failure undoes only the nested part": Effect.gen(
    function* () {
      const { afterCommit, transaction } = yield* Database;
      const flag = yield* createFlag;
      const signals = yield* Ref.make<readonly string[]>([]);

      const signal = (name: string) =>
        afterCommit(Ref.update(signals, (sent) => [...sent, name]));

      yield* transaction(
        Effect.gen(function* () {
          yield* bumpVersion(flag, 2);
          yield* signal("outer");
          yield* transaction(
            bumpVersion(flag, 3).pipe(
              Effect.andThen(signal("nested")),
              Effect.andThen(Effect.fail("failed"))
            )
          ).pipe(Effect.ignore);
          assert.deepEqual(yield* Ref.get(signals), []);
        })
      );

      assert.equal(yield* readVersion(flag), 2);
      assert.deepEqual(yield* Ref.get(signals), ["outer"]);
    }
  ),

  "one of two concurrent changes wins and signals once": Effect.gen(
    function* () {
      const { afterCommit, transaction } = yield* Database;
      const flag = yield* createFlag;
      const signals = yield* Ref.make<readonly number[]>([]);

      const save = transaction(
        Effect.gen(function* () {
          const revision = yield* saveConfig(flag, 1);
          yield* afterCommit(
            Ref.update(signals, (sent) => [...sent, revision])
          );
          yield* Effect.sleep("50 millis");
        })
      ).pipe(
        Effect.as("saved"),
        Effect.catchTag("RevisionConflict", () => Effect.succeed("conflict"))
      );

      const outcomes = yield* Effect.all([save, save], {
        concurrency: "unbounded",
      });

      assert.deepEqual(outcomes.toSorted(), ["conflict", "saved"]);
      assert.deepEqual(yield* Ref.get(signals), [2]);
      assert.equal(yield* readVersion(flag), 2);
    }
  ),

  "a listener that reads after a signal sees the change": Effect.gen(
    function* () {
      const { announce, changes } = yield* ChangeSignal;
      const { transaction } = yield* Database;
      const flag = yield* createFlag;
      const isListening = yield* Deferred.make();

      const listener = yield* changes(flag.environment).pipe(
        Stream.mapEffect(() => readVersion(flag)),
        Stream.tap(() => Deferred.succeed(isListening, undefined)),
        Stream.takeUntil((version) => version === 2),
        Stream.runDrain,
        Effect.timeout("10 seconds"),
        Effect.orDie,
        Effect.forkChild
      );

      yield* Deferred.await(isListening);
      yield* transaction(
        announce([flag.environment]).pipe(
          Effect.andThen(bumpVersion(flag, 2)),
          Effect.andThen(Effect.sleep("50 millis"))
        )
      );
      yield* Fiber.join(listener);
    }
  ),

  "values come back as they were written": Effect.gen(function* () {
    const { select, tables, update } = yield* Database;
    const { flag } = yield* createFlag;

    const written = {
      clientSide: false,
      createdAt: DateTime.toDateUtc(
        DateTime.makeUnsafe("1969-12-31T23:59:58.123Z")
      ),
      variants: [
        {
          id: "json",
          value: {
            z: [null, true, 0.1, 1e21, -7],
            a: { text: 'ü 🚩 "quoted" \\ \u0000 \uD800', empty: {} },
          },
        },
        { id: "null", value: null },
      ],
    } satisfies Partial<Tables["flags"]["$inferInsert"]>;

    yield* update(tables.flags).set(written).where(eq(tables.flags.id, flag));

    const [read] = yield* select({
      clientSide: tables.flags.clientSide,
      createdAt: tables.flags.createdAt,
      variants: tables.flags.variants,
    })
      .from(tables.flags)
      .where(eq(tables.flags.id, flag));

    assert.ok(read);
    assert.deepEqual(read, written);
    assert.equal(yield* toJson(read.variants), yield* toJson(written.variants));
  }),

  "stored JSON that breaks the contract is a defect": Effect.gen(function* () {
    const { select, tables, update } = yield* Database;
    const { flag } = yield* createFlag;
    const ofFlag = eq(tables.flagRevisions.flagId, flag);

    yield* update(tables.flagRevisions)
      .set({ config: sql`'{"on":"yes"}'` })
      .where(ofFlag);

    const exit = yield* select()
      .from(tables.flagRevisions)
      .where(ofFlag)
      .pipe(Effect.exit);

    assert.ok(Exit.isFailure(exit));
    assert.ok(Cause.hasDies(exit.cause));
  }),

  "JSON that breaks the contract is not stored": Effect.gen(function* () {
    const { select, tables, transaction, update } = yield* Database;
    const { flag } = yield* createFlag;
    const ofFlag = eq(tables.flagRevisions.flagId, flag);
    const variant = { id: "on", value: true };
    const rule = { conditions: [], id: "rule", serve: config.fallthrough };

    const twoRules = Effect.suspend(() =>
      update(tables.flagRevisions)
        .set({ config: { ...config, rules: [rule, rule] } })
        .where(ofFlag)
    );

    const twoVariants = Effect.suspend(() =>
      update(tables.flags)
        .set({ variants: [variant, variant] })
        .where(eq(tables.flags.id, flag))
    );

    yield* Effect.forEach(
      [twoRules, twoVariants],
      Effect.fnUntraced(function* (write) {
        const exit = yield* transaction(write).pipe(Effect.exit);

        assert.ok(Exit.isFailure(exit));
        assert.ok(Cause.hasDies(exit.cause));
      }),
      { concurrency: 1, discard: true }
    );

    const [read] = yield* select().from(tables.flagRevisions).where(ofFlag);

    assert.deepEqual(read?.config, config);
  }),

  "a taken key is a unique violation and leaves the transaction usable":
    Effect.gen(function* () {
      const { expectUnique, insert, tables, transaction } = yield* Database;
      const flag = yield* createFlag;
      const id = EnvironmentIdSchema.make(yield* newId);

      const isKeyTaken = yield* transaction(
        Effect.gen(function* () {
          const taken = yield* isTaken(
            expectUnique(
              insert(tables.environments).values({
                createdAt: epoch,
                ...production,
                projectId: flag.project,
                version: 1,
                id,
              })
            )
          );

          yield* bumpVersion(flag, 2);

          return taken;
        })
      );

      assert.ok(isKeyTaken);
      assert.equal(yield* readVersion(flag), 2);
    }),

  "a taken primary key is a unique violation": Effect.gen(function* () {
    const { expectUnique, insert, tables } = yield* Database;
    const { environment, flag } = yield* createFlag;

    const isRevisionTaken = yield* isTaken(
      expectUnique(
        insert(tables.flagRevisions).values({
          createdAt: epoch,
          environmentId: environment,
          flagId: flag,
          revision: 1,
          config,
        })
      )
    );

    assert.ok(isRevisionTaken);
  }),

  "a missing parent is a defect, not a unique violation": Effect.gen(
    function* () {
      const { expectUnique, insert, tables } = yield* Database;
      const id = EnvironmentIdSchema.make(yield* newId);

      const exit = yield* expectUnique(
        insert(tables.environments).values({
          createdAt: epoch,
          ...production,
          projectId: ProjectIdSchema.make(id),
          version: 1,
          id,
        })
      ).pipe(Effect.exit);

      assert.ok(Exit.isFailure(exit));
      assert.ok(Cause.hasDies(exit.cause));
    }
  ),

  "the error of a query does not repeat its values": Effect.gen(function* () {
    const { insert, tables } = yield* Database;
    const id = EnvironmentIdSchema.make(yield* newId);

    const exit = yield* insert(tables.environments)
      .values({
        createdAt: epoch,
        ...production,
        projectId: ProjectIdSchema.make(id),
        version: 1,
        id,
      })
      .pipe(Effect.exit);

    assert.ok(Exit.isFailure(exit));
    assert.ok(!Cause.pretty(exit.cause).includes(id));
  }),

  "a deleted project takes its flags along and leaves its audit events":
    Effect.gen(function* () {
      const db = yield* Database;
      const { auditEvents, flagConfigs, projects } = db.tables;
      const { flag, project } = yield* createFlag;

      yield* db.insert(auditEvents).values({
        createdAt: epoch,
        event: { type: "project.deleted" },
        id: yield* newId,
        projectId: project,
      });
      yield* db.delete(projects).where(eq(projects.id, project));

      const [configs] = yield* db
        .select({ left: count() })
        .from(flagConfigs)
        .where(eq(flagConfigs.flagId, flag));

      assert.equal(configs?.left, 0);
      assert.equal(
        yield* db.$count(auditEvents, eq(auditEvents.projectId, project)),
        1
      );
    }),
};

export const scenarios = Record.map(cases, Effect.orDie);
