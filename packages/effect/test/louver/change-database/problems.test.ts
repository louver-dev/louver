import { assert, describe, it } from "@effect/vitest";
import * as Deferred from "effect/Deferred";
import type * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Fiber from "effect/Fiber";
import * as Fn from "effect/Function";
import * as Semaphore from "effect/Semaphore";
import * as TestClock from "effect/testing/TestClock";

import {
  checkout,
  color,
  createMemory,
  editor,
  passTime,
  startServer,
} from "#test/setup/app.ts";

describe("a change of a database that does not work as it should", () => {
  it.effect(
    "fails after 30 seconds if `save` hangs, and the next one works",
    () =>
      Effect.gen(function* () {
        const { database } = createMemory();
        const mayEnd = yield* Deferred.make<boolean>();
        let isStuck = true;

        const { as } = yield* startServer({
          load: database.load,
          save: (next, change) =>
            isStuck
              ? mayEnd.pipe(Deferred.await, Effect.uninterruptible)
              : database.save(next, change),
        });

        const change = yield* as(editor)
          .turnOn(checkout)
          .pipe(Effect.flip, Effect.forkChild);

        yield* TestClock.adjust("29 seconds");

        assert.isUndefined(change.pollUnsafe());

        yield* TestClock.adjust("1 second");

        const { _tag, message } = yield* Fiber.join(change);

        assert.strictEqual(_tag, "DatabaseFailed");

        assert.match(message, /Nobody knows whether it stored the change/u);

        isStuck = false;

        yield* as(editor).turnOn(checkout);

        yield* Deferred.succeed(mayEnd, false);
      })
  );

  it.effect.each<{
    readonly release: Effect.Effect<void>;
    readonly what: string;
    readonly write: Duration.Input;
  }>([
    { release: Effect.void, what: "answers late", write: "40 seconds" },
    {
      release: Effect.sleep("40 seconds"),
      what: "gives its connection back late",
      write: "0 seconds",
    },
    {
      release: Effect.die("connection lost"),
      what: "cannot give its connection back",
      write: "0 seconds",
    },
  ])("is there for a later read, also if `save` $what", ({ release, write }) =>
    Effect.gen(function* () {
      const { database } = createMemory();
      const pool = yield* Semaphore.make(1);

      const { as, get } = yield* startServer(
        {
          load: pool.withPermit(database.load),
          save: Effect.fnUntraced(function* (next, change) {
            yield* pool.takeScoped(1);

            yield* Effect.addFinalizer(() => release);

            return yield* database
              .save(next, change)
              .pipe(Effect.delay(write), Effect.uninterruptible);
          }),
        },
        { refreshSeconds: Number.POSITIVE_INFINITY }
      );

      const before = yield* get(color);

      const change = yield* as(editor)
        .serve(color, "red")
        .pipe(Effect.forkChild);

      yield* TestClock.adjust("40 seconds");

      const exit = yield* Fiber.await(change);

      yield* TestClock.adjust("1 millis");

      const after = yield* get(color);

      assert.isTrue(Exit.isFailure(exit));

      assert.deepStrictEqual([before, after], ["grey", "red"]);
    })
  );

  it.effect("fails when `save` does not say whether it stored it", () =>
    Effect.gen(function* () {
      const { database } = createMemory();

      const { as } = yield* startServer({
        load: database.load,
        // SAFETY: The app breaks its type on purpose, and Louver has to notice it.
        save: () => Effect.succeed(Fn.cast<string, boolean>("stored")),
      });

      const { _tag, message } = yield* as(editor)
        .turnOn(checkout)
        .pipe(Effect.flip);

      assert.strictEqual(_tag, "DatabaseFailed");

      assert.include(message, "`save` has to return true or false");
    })
  );

  it.effect("fails when `save` never stores it", () =>
    Effect.gen(function* () {
      const { database } = createMemory();

      const { as } = yield* startServer({
        load: database.load,
        save: () => Effect.succeed(false),
      });

      const { _tag } = yield* as(editor)
        .turnOn(checkout)
        .pipe(Effect.flip, passTime);

      assert.strictEqual(_tag, "NeverSaved");
    })
  );

  it.effect("fails when `load` returns older flags than before", () =>
    Effect.gen(function* () {
      const { database } = createMemory();
      const empty = createMemory().database;
      let { load } = database;

      const { as } = yield* startServer({
        load: Effect.suspend(() => load),
        save: database.save,
      });

      yield* as(editor).serve(color, "red");

      ({ load } = empty);

      const { _tag, message } = yield* as(editor)
        .deleteFlag(color)
        .pipe(Effect.flip, passTime);

      assert.strictEqual(_tag, "DatabaseFailed");

      assert.strictEqual(message, "`load` returned older flags than before");
    })
  );
});
