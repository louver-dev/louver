import assert from "node:assert/strict";

import * as Cause from "effect/Cause";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Fiber from "effect/Fiber";
import * as EffectNumber from "effect/Number";
import * as Ref from "effect/Ref";

import { Database } from "../../src/database.ts";
import type { LouverDatabase } from "../../src/louver-database.ts";
import type { Flag } from "./flag.ts";
import { bumpVersion, createFlag, readVersion } from "./flag.ts";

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

export const transactionScenarios = {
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
};
