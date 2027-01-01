import assert from "node:assert/strict";

import * as Cause from "effect/Cause";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Fiber from "effect/Fiber";
import * as Num from "effect/Number";
import * as Ref from "effect/Ref";
import * as SqlClient from "effect/sql/SqlClient";

import { Database } from "#db/database.ts";

import type { Flag } from "./flag.ts";
import { bumpVersion, createFlag, readVersion } from "./flag.ts";

const keepsNothing = Effect.fnUntraced(function* <E, R>(
  end: Effect.Effect<unknown, E, R>
) {
  const db = yield* Database;
  const flag = yield* createFlag;
  const signals = yield* Ref.make(0);
  const signal = db.afterCommit(Ref.update(signals, Num.increment));

  const exit = yield* db
    .transaction(
      Effect.gen(function* () {
        yield* bumpVersion(flag, 2);

        yield* signal;

        yield* db.transaction(Effect.andThen(bumpVersion(flag, 3), signal));

        yield* end;
      }),
      { timeLimit: "200 millis" }
    )
    .pipe(Effect.exit);

  assert.ok(Exit.isFailure(exit));

  const versionAfterRollback = yield* readVersion(flag);

  assert.equal(versionAfterRollback, 1);

  const signalsAfterRollback = yield* Ref.get(signals);

  assert.equal(signalsAfterRollback, 0);

  yield* db.transaction(bumpVersion(flag, 4));

  const versionAfterRetry = yield* readVersion(flag);

  assert.equal(versionAfterRetry, 4);

  return exit.cause;
});

const assertTimeout = <A, E>(exit: Exit.Exit<A, E>) => {
  assert.ok(Exit.isFailure(exit));

  exit.cause.pipe(Cause.squash, Cause.isTimeoutError, assert.ok);
};

const startRollback = Effect.fnUntraced(function* (flag: Flag) {
  const db = yield* Database;
  const isWritten = yield* Deferred.make();
  const isOver = yield* Ref.make(false);

  const transaction = yield* bumpVersion(flag, 2).pipe(
    Effect.andThen(Deferred.succeed(isWritten, undefined)),
    Effect.andThen(Effect.sleep("50 millis")),
    Effect.andThen(Ref.set(isOver, true)),
    Effect.andThen(Effect.fail("failed")),
    (writes) => db.transaction(writes),
    Effect.ignore,
    Effect.forkChild
  );

  yield* Deferred.await(isWritten);

  return { isOver, transaction };
});

export const transactionScenarios = {
  "a failure rolls back nested and outer writes": Effect.gen(function* () {
    const cause = yield* keepsNothing(Effect.fail("failed"));

    assert.equal(Cause.squash(cause), "failed");
  }),

  "the time limit rolls back nested and outer writes": Effect.gen(function* () {
    const cause = yield* keepsNothing(Effect.never);

    cause.pipe(Cause.squash, Cause.isTimeoutError, assert.ok);
  }),

  "the time limit also ends a nested transaction of another fiber": Effect.gen(
    function* () {
      const db = yield* Database;
      const flag = yield* createFlag;
      const nested = yield* Deferred.make<Exit.Exit<never>>();

      const cause = yield* keepsNothing(
        bumpVersion(flag, 2).pipe(
          Effect.andThen(Effect.never),
          (writes) => db.transaction(writes),
          Effect.exit,
          Effect.flatMap((exit) => Deferred.succeed(nested, exit)),
          Effect.forkDetach,
          Effect.andThen(Effect.never)
        )
      );

      cause.pipe(Cause.squash, Cause.isTimeoutError, assert.ok);

      const exit = yield* Deferred.await(nested);

      assertTimeout(exit);

      const versionAfterRollback = yield* readVersion(flag);

      assert.equal(versionAfterRollback, 1);
    }
  ),

  "a nested transaction with a shorter time limit ends only itself": Effect.gen(
    function* () {
      const db = yield* Database;
      const flag = yield* createFlag;

      const nested = bumpVersion(flag, 3).pipe(
        Effect.andThen(Effect.never),
        (writes) => db.transaction(writes, { timeLimit: "50 millis" })
      );

      const exit = yield* bumpVersion(flag, 2).pipe(
        Effect.andThen(Effect.exit(nested)),
        (writes) => db.transaction(writes)
      );

      assertTimeout(exit);

      const version = yield* readVersion(flag);

      assert.equal(version, 2);
    }
  ),

  "a transaction of the host after the commit has no time limit": Effect.gen(
    function* () {
      const sql = yield* SqlClient.SqlClient;
      const db = yield* Database;
      const flag = yield* createFlag;

      const write = Effect.sleep("10 millis").pipe(
        Effect.andThen(bumpVersion(flag, 2)),
        (writes) => db.transaction(writes),
        sql.withTransaction,
        Effect.orDie
      );

      yield* Effect.sleep("60 millis").pipe(
        Effect.andThen(write),
        sql.afterCommit,
        (writes) => db.transaction(writes, { timeLimit: "50 millis" })
      );

      const version = yield* readVersion(flag);

      assert.equal(version, 2);
    }
  ),

  "a read waits for an open transaction and sees nothing of it": Effect.gen(
    function* () {
      const flag = yield* createFlag;
      const { isOver } = yield* startRollback(flag);
      const version = yield* readVersion(flag);
      const hasWaited = yield* Ref.get(isOver);

      assert.deepEqual([version, hasWaited], [1, true]);
    }
  ),

  "a write waits for an open transaction and stays after its rollback":
    Effect.gen(function* () {
      const flag = yield* createFlag;
      const { isOver, transaction } = yield* startRollback(flag);

      yield* bumpVersion(flag, 3);

      const hasWaited = yield* Ref.get(isOver);

      yield* Fiber.join(transaction);

      const version = yield* readVersion(flag);

      assert.deepEqual([version, hasWaited], [3, true]);
    }),

  "an interruption from outside rolls back": Effect.gen(function* () {
    const db = yield* Database;
    const flag = yield* createFlag;
    const written = yield* Deferred.make();

    const fiber = yield* db
      .transaction(
        bumpVersion(flag, 2).pipe(
          Effect.andThen(Deferred.succeed(written, undefined)),
          Effect.andThen(Effect.never)
        )
      )
      .pipe(Effect.forkChild);

    yield* Deferred.await(written);

    yield* Fiber.interrupt(fiber);

    const versionAfterInterruption = yield* readVersion(flag);

    assert.equal(versionAfterInterruption, 1);
  }),

  "joins a transaction of the host": Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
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

    assert.equal(versionAfterRollback, 1);
  }),

  "all queries of a snapshot see the same state": Effect.gen(function* () {
    const db = yield* Database;
    const flag = yield* createFlag;
    const hasRead = yield* Deferred.make();

    const write = yield* Deferred.await(hasRead).pipe(
      Effect.andThen(bumpVersion(flag, 2)),
      Effect.forkChild
    );

    const versions = yield* db.snapshot(
      Effect.all(
        [
          Effect.tap(readVersion(flag), () =>
            Deferred.succeed(hasRead, undefined)
          ),
          Effect.andThen(Effect.sleep("50 millis"), readVersion(flag)),
        ],
        { concurrency: 1 }
      )
    );

    yield* Fiber.join(write);

    assert.deepEqual(versions, [1, 1]);

    const versionAfterSnapshot = yield* readVersion(flag);

    assert.equal(versionAfterSnapshot, 2);
  }),

  "a caught nested failure undoes only the nested part": Effect.gen(
    function* () {
      const db = yield* Database;
      const flag = yield* createFlag;
      const signals = yield* Ref.make<readonly string[]>([]);

      const signal = (name: string) =>
        db.afterCommit(Ref.update(signals, (sent) => [...sent, name]));

      yield* db.transaction(
        Effect.gen(function* () {
          yield* bumpVersion(flag, 2);

          yield* signal("outer");

          yield* db
            .transaction(
              bumpVersion(flag, 3).pipe(
                Effect.andThen(signal("nested")),
                Effect.andThen(Effect.fail("failed"))
              )
            )
            .pipe(Effect.ignore);

          const signalsBeforeCommit = yield* Ref.get(signals);

          assert.deepEqual(signalsBeforeCommit, []);
        })
      );

      const committedVersion = yield* readVersion(flag);

      assert.equal(committedVersion, 2);

      const signalsAfterCommit = yield* Ref.get(signals);

      assert.deepEqual(signalsAfterCommit, ["outer"]);
    }
  ),
};
