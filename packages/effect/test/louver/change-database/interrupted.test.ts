import { assert, describe, it } from "@effect/vitest";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Fn from "effect/Function";
import * as Logger from "effect/Logger";
import * as Scheduler from "effect/Scheduler";
import * as TestClock from "effect/testing/TestClock";

import {
  checkout,
  color,
  createMemory,
  editor,
  passTime,
  startServer,
} from "#test/setup/app.ts";

describe("a change that somebody interrupts", () => {
  it.effect("is not repeated after the change of another server", () =>
    Effect.gen(function* () {
      const { changes, database } = createMemory();
      const other = yield* startServer(database);

      yield* other.as(editor).serve(color, "red");

      const { as } = yield* startServer({
        load: database.load,
        save: (next, change) =>
          Effect.suspend(() => database.save(next, change)).pipe(
            Effect.delay("10 millis")
          ),
      });

      const change = yield* as({ id: "18", role: "editor" })
        .serve(color, "blue", { replace: true })
        .pipe(Effect.forkChild);

      yield* TestClock.adjust("5 millis");

      yield* Fiber.interrupt(change);

      yield* other.as(editor).serve(color, "green", { replace: true });

      yield* TestClock.adjust("1 hour");

      const people = Arr.map(changes, ({ by }) => by);

      assert.deepStrictEqual(people, ["17", "17"]);
    })
  );

  it.effect("is not repeated if it waits for the next attempt", () =>
    Effect.gen(function* () {
      let saves = 0;

      const { as } = yield* startServer({
        load: createMemory().database.load,
        save: () =>
          Effect.sync(() => {
            saves += 1;

            return false;
          }),
      });

      const change = yield* Effect.forkChild(as(editor).turnOn(checkout));

      yield* TestClock.adjust("0 millis");

      yield* Fiber.interrupt(change);

      yield* TestClock.adjust("1 hour");

      assert.strictEqual(saves, 1);
    })
  );

  it.effect.each<{
    readonly how: string;
    readonly release?: Effect.Effect<void>;
    readonly save: Effect.Effect<boolean, string>;
  }>([
    { how: "fails", save: Effect.fail("No row for ada@example.com") },
    {
      how: "dies",
      save: Effect.die(new Error("No row for ada@example.com")),
    },
    {
      how: "cannot give its connection back",
      release: Effect.die("connection lost"),
      save: Effect.succeed(true),
    },
    {
      how: "does not say whether it stored it",
      // SAFETY: The app breaks its type on purpose, and Louver has to notice it.
      save: Effect.succeed(Fn.cast<string, boolean>("stored")),
    },
  ])(
    "has a warning in the log if `save` $how later",
    ({ release = Effect.void, save }) => {
      const logs: string[] = [];

      const logger = Logger.make((entry) => {
        logs.push(Logger.formatLogFmt.log(entry));
      });

      return Effect.gen(function* () {
        const { as } = yield* startServer({
          load: createMemory().database.load,
          save: () =>
            Effect.addFinalizer(() => release).pipe(
              Effect.andThen(save),
              Effect.delay("10 millis")
            ),
        });

        const change = yield* Effect.forkChild(as(editor).turnOn(checkout));

        yield* TestClock.adjust("5 millis");

        yield* Fiber.interrupt(change);

        yield* TestClock.adjust("5 millis");

        assert.lengthOf(logs, 1);

        assert.include(logs[0], "A change of the flags failed");

        assert.notInclude(logs[0], "ada@example.com");
      }).pipe(Effect.provide(Logger.layer([logger])));
    }
  );

  it.effect("goes on if `save` runs already", () =>
    Effect.gen(function* () {
      const { database } = createMemory();

      const { as, get } = yield* startServer(
        {
          load: database.load,
          save: (next, change) =>
            database.save(next, change).pipe(Effect.delay("10 millis")),
        },
        { refreshSeconds: Number.POSITIVE_INFINITY }
      );

      const before = yield* get(color);

      const change = yield* as(editor)
        .serve(color, "red")
        .pipe(Effect.forkChild);

      yield* TestClock.adjust("1 millis");

      yield* Fiber.interrupt(change);

      yield* TestClock.adjust("10 millis");

      const after = yield* get(color);

      assert.deepStrictEqual([before, after], ["grey", "red"]);
    })
  );

  it.effect.each(Arr.range(1, 20))(
    "does not stop the next one if it is interrupted after %s steps",
    (steps) =>
      Effect.gen(function* () {
        const { database } = createMemory();
        const { as } = yield* startServer(database);
        const people = as(editor);

        const first = yield* people
          .turnOn(checkout)
          .pipe(
            Effect.provideService(Scheduler.MaxOpsBeforeYield, steps),
            Effect.forkChild({ startImmediately: true })
          );

        yield* Fiber.interrupt(first);

        yield* people.serve(color, "red").pipe(passTime);

        const saved = yield* database.load;

        assert.property(saved?.flags, "color");
      })
  );

  it.effect(
    "makes the next one wait until 30 seconds after the start of `save`",
    () =>
      Effect.gen(function* () {
        const { database } = createMemory();
        let isStuck = true;

        const { as } = yield* startServer({
          load: database.load,
          save: (next, change) =>
            isStuck ? Effect.never : database.save(next, change),
        });

        const first = yield* Effect.forkChild(as(editor).turnOn(checkout));

        yield* TestClock.adjust("1 second");

        isStuck = false;

        const second = yield* Effect.forkChild(as(editor).serve(color, "red"));

        yield* TestClock.adjust("28 seconds");

        yield* Fiber.interrupt(first);

        assert.isUndefined(second.pollUnsafe());

        yield* TestClock.adjust("1 second");

        yield* Fiber.join(second);
      })
  );

  it.effect("is stored before the next one", () =>
    Effect.gen(function* () {
      const { database } = createMemory();

      const { as, get } = yield* startServer(
        {
          load: database.load,
          save: (next, change) =>
            database.save(next, change).pipe(Effect.delay("10 millis")),
        },
        { refreshSeconds: Number.POSITIVE_INFINITY }
      );

      const people = as(editor);

      yield* people.turnOff(checkout).pipe(passTime);

      const before = yield* get(checkout);
      const first = yield* people.turnOn(checkout).pipe(Effect.forkChild);

      yield* TestClock.adjust("1 millis");

      yield* Fiber.interrupt(first);

      yield* people.turnOff(checkout).pipe(passTime);

      const after = yield* get(checkout);
      const saved = yield* database.load;

      assert.deepStrictEqual([before, after], [false, false]);

      assert.deepStrictEqual(
        [saved?.version, saved?.flags["checkout"]?.on],
        [3, false]
      );
    })
  );
});
