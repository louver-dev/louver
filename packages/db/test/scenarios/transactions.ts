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

import { bumpVersion, createFlag, readVersion } from "./flag.ts";

const keepsNothing = Effect.fnUntraced(function* <E>(
  end: Effect.Effect<unknown, E>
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

export const transactionScenarios = {
  "a failure rolls back nested and outer writes": Effect.gen(function* () {
    const cause = yield* keepsNothing(Effect.fail("failed"));

    assert.equal(Cause.squash(cause), "failed");
  }),

  "the time limit rolls back nested and outer writes": Effect.gen(function* () {
    const cause = yield* keepsNothing(Effect.never);

    cause.pipe(Cause.squash, Cause.isTimeoutError, assert.ok);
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
