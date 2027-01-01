import { assert, describe, it } from "@effect/vitest";
import type { ChangeRecord } from "@louver/core/change/step";
import type { SavedFlags } from "@louver/core/saved";
import * as Arr from "effect/Array";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Order from "effect/Order";
import * as Schema from "effect/Schema";
import * as TestClock from "effect/testing/TestClock";

import {
  checkout,
  color,
  createMemory,
  editor,
  passTime,
  startServer,
} from "#test/setup/app.ts";

const Delays = Schema.Array(
  Schema.Int.check(Schema.isBetween({ maximum: 300, minimum: 0 }))
).check(Schema.isMinLength(2), Schema.isMaxLength(6));

const slow = (
  { load, save }: ReturnType<typeof createMemory>["database"],
  delay: number
) => ({
  load: Effect.delay(load, `${delay} millis`),
  save: (next: SavedFlags, change: ChangeRecord) =>
    Effect.delay(save(next, change), `${delay} millis`),
});

const at = DateTime.makeUnsafe("2027-01-01T09:30:00Z");

describe("a change", () => {
  it.effect(
    "is there for the next read, and says who changed what and when",
    () =>
      Effect.gen(function* () {
        const { changes, database } = createMemory();
        const { as, get } = yield* startServer(database);

        yield* at.pipe(DateTime.toEpochMillis, TestClock.setTime);

        const before = yield* get(color);

        yield* as(editor).serve(color, "red");

        const value = yield* get(color);

        assert.deepStrictEqual([before, value], ["grey", "red"]);

        assert.deepStrictEqual(changes, [
          {
            at: DateTime.toDateUtc(at),
            by: "17",
            changed: [{ how: "added", key: "color", what: "flag" }],
          },
        ]);
      })
  );

  it.effect("waits for the one before it in the same process", () =>
    Effect.gen(function* () {
      const { database } = createMemory();
      const { load, save } = slow(database, 100);
      let saves = 0;

      const { as } = yield* startServer({
        load,
        save: (next, change) => {
          saves += 1;

          return save(next, change);
        },
      });

      yield* Effect.forEach(
        ["first", "second", "third"],
        (tag) =>
          as(editor).changeFlag(color, (flag) => ({
            ...flag,
            tags: [...flag.tags, tag],
          })),
        { concurrency: "unbounded" }
      ).pipe(passTime);

      const saved = yield* database.load;

      assert.deepStrictEqual(saved?.flags["color"]?.tags, [
        "first",
        "second",
        "third",
      ]);

      assert.strictEqual(saves, 3);
    })
  );

  it.effect("that nobody waits for any more does not stop the next one", () =>
    Effect.gen(function* () {
      const { changes, database } = createMemory();
      const { as } = yield* startServer(slow(database, 100));
      const people = as(editor);

      const first = yield* Effect.forkChild(people.serve(color, "red"));
      const second = yield* Effect.forkChild(people.serve(color, "green"));
      const third = yield* Effect.forkChild(people.turnOn(checkout));

      yield* TestClock.adjust("50 millis");

      yield* Fiber.interruptAll([first, second]);

      yield* third.pipe(Fiber.join, passTime);

      const saved = yield* database.load;

      assert.hasAllKeys(saved?.flags, ["checkout"]);

      assert.lengthOf(changes, 1);
    })
  );

  it.effect(
    "is not hidden by a slow load from before somebody restored the database",
    () =>
      Effect.gen(function* () {
        const old = createMemory().database;
        const restored = createMemory().database;
        const other = (yield* startServer(old)).as(editor);

        yield* other.serve(color, "green");

        yield* other.serve(color, "blue");

        let load = Effect.delay(old.load, "1 second");

        const server = yield* startServer({
          load: Effect.suspend(() => load),
          save: (next, change) =>
            Effect.tap(restored.save(next, change), Effect.sleep("2 seconds")),
        });

        yield* Effect.forkChild(server.get(color));

        yield* TestClock.adjust("1 millis");

        ({ load } = restored);

        const change = yield* server
          .as(editor)
          .serve(color, "red")
          .pipe(Effect.forkChild);

        yield* TestClock.adjust("2 seconds");

        yield* Fiber.join(change);

        const value = yield* server.get(color);

        assert.strictEqual(value, "red");
      })
  );

  it.effect("does not hide a mistake in the function of the app", () =>
    Effect.gen(function* () {
      const { as } = yield* startServer(createMemory().database);
      const mistake = new Error("a mistake");

      const defect = yield* as(editor)
        .changeFlag(color, () => {
          throw mistake;
        })
        .pipe(Effect.catchDefect(Effect.succeed));

      assert.strictEqual(defect, mistake);
    })
  );
});

describe("changes of several servers at the same time", () => {
  it.effect.prop(
    "all arrive, in any order of the answers",
    { delays: Delays },
    ({ delays }) =>
      Effect.gen(function* () {
        const { changes, database } = createMemory();

        yield* passTime(
          Effect.forEach(
            delays,
            Effect.fnUntraced(function* (delay, index) {
              const { as } = yield* startServer(slow(database, delay));

              yield* as(editor).changeFlag(color, (flag) => ({
                ...flag,
                tags: [...flag.tags, `${index}`],
              }));
            }),
            { concurrency: "unbounded" }
          )
        );

        const saved = yield* database.load;

        assert.deepStrictEqual(
          Arr.sort(saved?.flags["color"]?.tags ?? [], Order.String),
          Arr.makeBy(delays.length, String)
        );

        assert.lengthOf(changes, delays.length);
      })
  );
});
