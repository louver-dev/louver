import { assert, describe, it } from "@effect/vitest";
import * as LouverError from "@louver/effect/LouverError";
import * as Arr from "effect/Array";
import * as Context from "effect/Context";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Fiber from "effect/Fiber";
import * as Logger from "effect/Logger";
import * as Scheduler from "effect/Scheduler";
import * as Scope from "effect/Scope";
import * as TestClock from "effect/testing/TestClock";

import {
  checkout,
  color,
  createMemory,
  editor,
  startServer,
} from "#test/setup/app.ts";

const { save } = createMemory().database;

const Place = Context.Reference("test/Place", {
  defaultValue: () => "the app",
});

const startWithRed = Effect.fnUntraced(function* (refreshSeconds?: number) {
  const { database } = createMemory();
  const other = yield* startServer(database);
  let load: Effect.Effect<object | undefined, string> = database.load;
  let loads = 0;

  yield* other.as(editor).serve(color, "red");

  const server = yield* startServer(
    {
      load: Effect.suspend(() => {
        loads += 1;

        return load;
      }),
      save: database.save,
    },
    refreshSeconds === undefined ? {} : { refreshSeconds }
  );

  return {
    database,
    server,
    loads: () => loads,
    other: other.as(editor),
    loadWith: (next: typeof load) => {
      load = next;
    },
  };
});

describe("a database that hangs", () => {
  it.effect("delays only the first read, by 5 seconds", () =>
    Effect.gen(function* () {
      const { get } = yield* startServer({ load: Effect.never, save });

      const first = yield* Effect.forkChild(get(checkout));

      yield* TestClock.adjust("4999 millis");

      assert.isUndefined(first.pollUnsafe());

      yield* TestClock.adjust("1 millis");

      const answer = yield* Fiber.join(first);

      assert.isFalse(answer);

      const value = yield* get(checkout);

      assert.isFalse(value);
    })
  );

  it.effect("delays a read by one second after a long pause", () =>
    Effect.gen(function* () {
      const { loadWith, server } = yield* startWithRed();

      yield* server.get(color);

      loadWith(Effect.never);

      yield* TestClock.adjust("1 hour");

      const answer = yield* Effect.forkChild(server.get(color));

      yield* TestClock.adjust("999 millis");

      assert.isUndefined(answer.pollUnsafe());

      yield* TestClock.adjust("1 millis");

      const value = yield* Fiber.join(answer);

      assert.strictEqual(value, "red");
    })
  );
});

describe("a load", () => {
  it.effect("runs in the background when the flags are old", () =>
    Effect.gen(function* () {
      const { other, server } = yield* startWithRed();

      yield* server.get(color);

      yield* other.serve(color, "blue");

      yield* TestClock.adjust("4999 millis");

      const early = yield* server.get(color);

      yield* TestClock.adjust("1 millis");

      const startsLoad = yield* server.get(color);

      yield* Effect.yieldNow;

      const afterLoad = yield* server.get(color);

      assert.deepStrictEqual(
        [early, startsLoad, afterLoad],
        ["red", "red", "blue"]
      );
    })
  );

  it.effect("waits for `refreshSeconds`", () =>
    Effect.gen(function* () {
      const { loads, server } = yield* startWithRed(60);

      yield* server.get(color);

      yield* TestClock.adjust("59 seconds");

      yield* server.get(color);

      assert.strictEqual(loads(), 1);

      yield* TestClock.adjust("1 second");

      yield* server.get(color);

      yield* Effect.yieldNow;

      assert.strictEqual(loads(), 2);
    })
  );

  it.effect("is the only one, also if two people ask at the same moment", () =>
    Effect.gen(function* () {
      const { loads, server } = yield* startWithRed();

      const values = yield* Effect.all([server.get(color), server.get(color)], {
        concurrency: "unbounded",
      }).pipe(Effect.provideService(Scheduler.MaxOpsBeforeYield, 1));

      assert.deepStrictEqual(values, ["red", "red"]);

      assert.strictEqual(loads(), 1);
    })
  );

  it.effect("is for all users, also when the first one leaves", () =>
    Effect.gen(function* () {
      const { database, loads, loadWith, server } = yield* startWithRed();
      const answer = yield* Deferred.make<undefined>();

      loadWith(Effect.andThen(Deferred.await(answer), database.load));

      const first = yield* Effect.forkChild(server.get(color));
      const second = yield* Effect.forkChild(server.get(color));

      yield* Effect.yieldNow;

      yield* Fiber.interrupt(first);

      yield* Deferred.succeed(answer, undefined);

      const value = yield* Fiber.join(second);

      assert.strictEqual(value, "red");

      assert.strictEqual(loads(), 1);
    })
  );

  it.effect(
    "has the services of the app, and not those of the user who started it",
    () =>
      Effect.gen(function* () {
        const places: string[] = [];

        const { get } = yield* startServer({
          save,
          load: Effect.map(Place, (place) => {
            places.push(place);
          }),
        });

        yield* Effect.provideService(get(color), Place, "a transaction");

        assert.deepStrictEqual(places, ["the app"]);
      })
  );

  it.effect("ends with the layer", () =>
    Effect.gen(function* () {
      const scope = yield* Scope.make();
      const started = yield* Deferred.make<undefined>();
      let hasEnded = false;

      const { get } = yield* startServer({
        save,
        load: Deferred.succeed(started, undefined).pipe(
          Effect.andThen(Effect.never),
          Effect.onInterrupt(() =>
            Effect.sync(() => {
              hasEnded = true;
            })
          )
        ),
      }).pipe(Scope.provide(scope));

      yield* Effect.forkChild(get(color));

      yield* Deferred.await(started);

      yield* Scope.close(scope, Exit.void);

      assert.isTrue(hasEnded);
    })
  );

  it.effect(
    "runs again for `refresh`, because the one before may have old flags",
    () =>
      Effect.gen(function* () {
        const { loads, other, server } = yield* startWithRed();

        yield* Effect.forkChild(server.get(color));

        yield* Effect.yieldNow;

        yield* other.serve(color, "blue");

        yield* server.refresh;

        const value = yield* server.get(color);

        assert.strictEqual(value, "blue");

        assert.strictEqual(loads(), 2);
      })
  );
});

describe("a load during a change", () => {
  it.effect("also brings a later change of another server", () =>
    Effect.gen(function* () {
      const { database, loads, loadWith, other, server } =
        yield* startWithRed();

      const mayAnswer = yield* Deferred.make<undefined>();

      yield* server.get(color);

      loadWith(Effect.andThen(Deferred.await(mayAnswer), database.load));

      const refreshed = yield* Effect.forkChild(server.refresh);

      yield* TestClock.adjust("1 millis");

      loadWith(database.load);

      yield* server.as(editor).serve(color, "blue");

      yield* other.serve(color, "green");

      yield* Deferred.succeed(mayAnswer, undefined);

      yield* Fiber.join(refreshed);

      const value = yield* server.get(color);

      assert.strictEqual(value, "green");

      assert.strictEqual(loads(), 4);
    })
  );
});

describe("a problem with the database", () => {
  it.effect("is not that the layer ends during a load", () => {
    const logs: string[] = [];

    const logger = Logger.make(({ message }) => {
      logs.push(String(message));
    });

    return Effect.gen(function* () {
      const scope = yield* Scope.make();

      const { get } = yield* startServer({
        save,
        load: Effect.acquireUseRelease(
          Effect.void,
          () => Effect.never,
          () => Effect.yieldNow
        ),
      }).pipe(Scope.provide(scope));

      yield* Effect.forkChild(get(color));

      yield* TestClock.adjust("1 millis");

      yield* Scope.close(scope, Exit.void);

      yield* TestClock.adjust("1 millis");

      assert.deepStrictEqual(logs, []);
    }).pipe(Effect.provide(Logger.layer([logger])));
  });

  it.effect("goes to the log, and the flags keep their last values", () => {
    const logs: string[] = [];

    const logger = Logger.make((entry) => {
      logs.push(Logger.formatLogFmt.log(entry));
    });

    return Effect.gen(function* () {
      const { loadWith, server } = yield* startWithRed();

      yield* server.get(color);

      loadWith(
        Effect.die(
          new LouverError.DatabaseFailed({
            message: "No row for ada@example.com",
          })
        )
      );

      yield* server.refresh;

      const closing = Object.assign(new TypeError("ada@example.com"), {
        code: "ECONNRESET",
      });

      loadWith(
        Effect.fail("no row").pipe(Effect.ensuring(Effect.die(closing)))
      );

      yield* server.refresh;

      loadWith(Effect.succeed({ format: 1 }));

      yield* server.refresh;

      const value = yield* server.get(color);

      assert.strictEqual(value, "red");

      const [lost, closed, damaged] = logs;

      assert.include(
        lost,
        "They keep their last values: `load` failed\\nCaused by DatabaseFailed\\n"
      );

      assert.include(lost, "The message is missing here");

      assert.include(closed, "Caused by TypeError with the code ECONNRESET");

      assert.notInclude(Arr.join(logs, "\n"), "ada@example.com");

      assert.include(
        damaged,
        "They keep their last values: Louver cannot read the saved flags"
      );
    }).pipe(Effect.provide(Logger.layer([logger])));
  });

  it.effect("has a type for a person who reads all flags", () =>
    Effect.gen(function* () {
      const { loadWith, server } = yield* startWithRed();

      const reason = server.as(editor).read.pipe(
        Effect.flip,
        Effect.map(({ message }) => message)
      );

      loadWith(Effect.fail("connection lost"));

      const failed = yield* reason;

      loadWith(Effect.succeed({ version: 1n }));

      const noJson = yield* reason;

      loadWith(Effect.succeed({ format: 1 }));

      const damaged = yield* reason;

      assert.strictEqual(failed, "`load` failed");

      assert.strictEqual(noJson, "`load` returned something that is not JSON");

      assert.include(damaged, "cannot read the saved flags");
    })
  );
});
