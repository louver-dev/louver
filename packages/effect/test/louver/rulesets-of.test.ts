import { assert, describe, it } from "@effect/vitest";
import { nothingSaved, rulesetOf } from "@louver/core/saved";
import * as Flag from "@louver/effect/Flag";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import * as TestClock from "effect/testing/TestClock";

import { rulesetsOf } from "#effect/louver/rulesets-of.ts";
import {
  checkout,
  color,
  createMemory,
  editor,
  startServer,
} from "#test/setup/app.ts";

const limits = Flag.make("limits", {
  default: { seats: 5 },
  schema: Schema.Struct({ seats: Schema.Int }),
});

const startTwo = Effect.fnUntraced(function* (refreshSeconds: number) {
  const { database } = createMemory();
  const other = yield* startServer(database);
  let loads = 0;

  const server = yield* startServer(
    {
      load: Effect.suspend(() => {
        loads += 1;

        return database.load;
      }),
      save: database.save,
    },
    { refreshSeconds }
  );

  return { server, loads: () => loads, other: other.as(editor) };
});

const collect = Effect.fnUntraced(function* <Value>(
  stream: Stream.Stream<Value>
) {
  const values: Value[] = [];

  const { interrupt } = yield* stream.pipe(
    Stream.runForEach((value) =>
      Effect.sync(() => {
        values.push(value);
      })
    ),
    Effect.forkChild,
    Effect.map((fiber) => ({ interrupt: Fiber.interrupt(fiber) }))
  );

  yield* TestClock.adjust("1 millis").pipe(Effect.repeat({ times: 2 }));

  return { interrupt, values };
});

describe("the rules of a database", () => {
  it.effect("have no listener after the end of the stream", () =>
    Effect.gen(function* () {
      const listeners = new Set<() => void>();

      const { interrupt } = yield* rulesetsOf({
        keepFresh: Effect.never,
        listen: (listener) => {
          listeners.add(listener);

          return () => {
            listeners.delete(listener);
          };
        },
        ready: Effect.void,
        ruleset: () => rulesetOf(nothingSaved),
      }).pipe(collect);

      assert.strictEqual(listeners.size, 1);

      yield* interrupt;

      assert.strictEqual(listeners.size, 0);
    })
  );
});

describe("the stream of a flag in a database", () => {
  it.effect("has each new value of another server after 5 seconds", () =>
    Effect.gen(function* () {
      const { other, server } = yield* startTwo(5);
      const { values } = yield* collect(server.changes(color));

      yield* other.serve(color, "red");

      yield* other.turnOn(checkout);

      yield* TestClock.adjust("4 seconds");

      assert.deepStrictEqual(values, ["grey"]);

      yield* TestClock.adjust("1 second");

      assert.deepStrictEqual(values, ["grey", "red"]);

      yield* other.turnOff(checkout);

      yield* TestClock.adjust("5 seconds");

      yield* other.deleteFlag(color);

      yield* TestClock.adjust("5 seconds");

      assert.deepStrictEqual(values, ["grey", "red", "grey"]);
    })
  );

  it.effect("starts with the saved value, not with the default", () =>
    Effect.gen(function* () {
      const { other, server } = yield* startTwo(5);

      yield* other.serve(color, "red");

      const { values } = yield* collect(server.changes(color));

      assert.deepStrictEqual(values, ["red"]);
    })
  );

  it.effect("does not repeat a value that has the same content", () =>
    Effect.gen(function* () {
      const { server } = yield* startTwo(5);
      const people = server.as(editor);

      yield* people.serve(limits, { seats: 9 });

      const { values } = yield* collect(server.changes(limits));

      yield* people.serve(limits, { seats: 9 }, { users: ["ada"] });

      yield* people.serve(limits, { seats: 9 });

      yield* TestClock.adjust("1 millis");

      assert.deepStrictEqual(values, [{ seats: 9 }]);
    })
  );

  it.effect("has a change of the same server at once", () =>
    Effect.gen(function* () {
      const { server } = yield* startTwo(5);
      const { values } = yield* collect(server.changes(color));

      yield* server.as(editor).serve(color, "red");

      yield* TestClock.adjust("1 millis");

      assert.deepStrictEqual(values, ["grey", "red"]);
    })
  );

  it.effect("loads the flags only while somebody runs it", () =>
    Effect.gen(function* () {
      const { loads, server } = yield* startTwo(5);
      const first = yield* collect(server.changes(color));
      const second = yield* collect(server.changes(checkout));

      yield* TestClock.adjust("20 seconds");

      assert.strictEqual(loads(), 5);

      yield* Effect.all([first.interrupt, second.interrupt], {
        concurrency: 1,
      });

      yield* TestClock.adjust("1 hour");

      assert.strictEqual(loads(), 5);
    })
  );

  it.effect("loads the flags at most once per second", () =>
    Effect.gen(function* () {
      const { loads, server } = yield* startTwo(0);

      yield* collect(server.changes(color)).pipe(
        Effect.andThen(TestClock.adjust("100 millis")),
        Effect.repeat({ times: 2 })
      );

      yield* TestClock.adjust("10 seconds");

      assert.strictEqual(loads(), 11);
    })
  );

  it.effect("has only the newest value for a slow reader", () =>
    Effect.gen(function* () {
      const { server } = yield* startTwo(5);

      const { values } = yield* server.changes(color).pipe(
        Stream.tap(() => Effect.sleep("1 second")),
        collect
      );

      yield* server.as(editor).serve(color, "red");

      yield* server.as(editor).serve(color, "blue", { replace: true });

      yield* TestClock.adjust("1 minute");

      assert.deepStrictEqual(values, ["grey", "blue"]);
    })
  );
});
