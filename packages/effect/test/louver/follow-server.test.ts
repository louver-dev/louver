import { assert, describe, it } from "@effect/vitest";
import * as Arr from "effect/Array";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Queue from "effect/Queue";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";

import { checkout, color } from "#test/setup/app.ts";
import { connect, openLouver } from "#test/setup/louver-server.ts";

const oneAfterTheOther = { concurrency: 1 } as const;

const users = Arr.makeBy(40, (index) => ({
  user: { key: `user-${index}`, plan: "pro" },
}));

const toJson = Schema.encodeEffect(Schema.fromJsonString(Schema.Unknown));

const follow = Effect.fnUntraced(function* <Value>(
  values: Stream.Stream<Value>
) {
  const queue = yield* Queue.unbounded<Value>();

  yield* values.pipe(
    Stream.runForEach((value) => Queue.offer(queue, value)),
    Effect.forkScoped
  );

  return { next: Queue.take(queue) };
});

describe("the flags of a server", () => {
  it.live(
    "are the same for each user as in the app that has the database",
    () =>
      Effect.gen(function* () {
        const app = yield* openLouver;

        yield* app.edit((people) =>
          people.turnOn(checkout, { percent: 50, where: { plan: "pro" } })
        );

        yield* app.edit((people) =>
          people.changeFlag(checkout, (flag) => ({ ...flag, clientSide: true }))
        );

        const { forClient, get, log } = yield* connect(app.handler, {
          sdkKey: `${app.keys.server}\n`,
        });

        const values = yield* Effect.forEach(
          users,
          (user) =>
            Effect.all(
              [get(checkout, user), forClient(user)],
              oneAfterTheOther
            ),
          oneAfterTheOther
        );

        const expected = yield* Effect.forEach(
          users,
          (user) =>
            Effect.promise(() =>
              Promise.all([app.get(checkout, user), app.forClient(user)])
            ),
          oneAfterTheOther
        );

        assert.deepStrictEqual(values, expected);

        assert.sameMembers(Arr.dedupe(Arr.map(values, ([isOn]) => isOn)), [
          true,
          false,
        ]);

        assert.deepStrictEqual(log, []);
      })
  );

  it.live("change at once, and a deleted flag has its default again", () =>
    Effect.gen(function* () {
      const { edit, handler, keys } = yield* openLouver;
      const { changes } = yield* connect(handler, { sdkKey: keys.server });
      const { next } = yield* changes(color).pipe(follow);

      const first = yield* next;

      yield* edit((people) => people.serve(color, "red"));

      const afterChange = yield* next;

      yield* edit((people) => people.deleteFlag(color));

      const afterDelete = yield* next;

      assert.deepStrictEqual(
        [first, afterChange, afterDelete],
        ["grey", "red", "grey"]
      );
    })
  );

  it.live("change to the newest value for a slow reader", () =>
    Effect.gen(function* () {
      const { edit, get, handler, keys } = yield* openLouver;
      const { changes } = yield* connect(handler, { sdkKey: keys.server });
      const isReading = yield* Deferred.make();
      const isDone = yield* Deferred.make();

      const { next } = yield* changes(color).pipe(
        Stream.tap(() => Deferred.succeed(isReading, undefined)),
        Stream.tap(() => Deferred.await(isDone)),
        follow
      );

      yield* Deferred.await(isReading);

      yield* edit((people) => people.serve(color, "red"));

      yield* edit((people) => people.serve(color, "blue", { replace: true }));

      yield* Effect.sleep("50 millis");

      yield* Deferred.succeed(isDone, undefined);

      const values = yield* Effect.all([next, next], oneAfterTheOther);
      const newest = yield* Effect.promise(() => get(color));

      assert.deepStrictEqual([...values, newest], ["grey", "blue", "blue"]);
    })
  );

  it.live("arrive if the server also says when to connect again", () =>
    Effect.gen(function* () {
      const { edit, handler, keys, sendToAll } = yield* openLouver;

      const { changes, log } = yield* connect(handler, {
        sdkKey: keys.server,
      });

      const { next } = yield* changes(color).pipe(follow);
      const first = yield* next;

      yield* sendToAll("retry: 3000\n\n");

      yield* edit((people) => people.serve(color, "red"));

      const second = yield* next;

      assert.deepStrictEqual([first, second], ["grey", "red"]);

      assert.deepStrictEqual(log, []);
    })
  );

  it.live(
    "keep their last values while the connection is lost, and then get the new ones",
    () =>
      Effect.gen(function* () {
        const { edit, endAnswers, handler, keys } = yield* openLouver;

        yield* edit((people) => people.serve(color, "red"));

        const { changes, get, log } = yield* connect(handler, {
          sdkKey: keys.server,
        });

        const { next } = yield* changes(color).pipe(follow);
        const first = yield* next;

        yield* endAnswers;

        yield* edit((people) => people.serve(color, "blue"));

        const offline = yield* get(color);
        const second = yield* next;

        assert.deepStrictEqual(
          [first, offline, second],
          ["red", "red", "blue"]
        );

        assert.lengthOf(log, 1);

        assert.include(log[0], "Louver closed the connection");
      })
  );

  it.live.each([
    { status: "ok" },
    { flags: null, segments: {}, version: 2 },
    {
      flags: {},
      removed: { flags: "color", segments: [] },
      segments: {},
      version: 2,
    },
    { flags: { color: { on: true } }, segments: {}, version: 2 },
  ])("keep their last values if the server sends %o", (answer) =>
    Effect.gen(function* () {
      const { edit, handler, keys, sendToAll } = yield* openLouver;

      yield* edit((people) => people.serve(color, "red"));

      const { get, log, requests } = yield* connect(handler, {
        sdkKey: keys.server,
      });

      const before = yield* get(color);
      const data = yield* toJson(answer);

      yield* sendToAll(`data: ${data}\n\n`);

      yield* Effect.sleep("10 millis").pipe(
        Effect.repeat({ until: () => requests.length === 2 })
      );

      const after = yield* get(color);

      assert.deepStrictEqual([before, after], ["red", "red"]);

      assert.include(Arr.join(log, "\n"), "Louver cannot use an answer");
    })
  );

  it.live.each([
    { kind: "client", reason: "This SDK key is for browsers" },
    { kind: "unknown", reason: "Louver does not know this SDK key" },
  ] as const)(
    "are the defaults with a key of the kind $kind, and the log says why",
    ({ kind, reason }) =>
      Effect.gen(function* () {
        const { edit, handler, keys } = yield* openLouver;

        yield* edit((people) => people.serve(color, "red"));

        const { get, log } = yield* connect(handler, { sdkKey: keys[kind] });
        const value = yield* get(color);

        assert.strictEqual(value, "grey");

        assert.lengthOf(log, 1);

        assert.include(log[0], reason);

        assert.notInclude(log[0], keys[kind]);
      })
  );
});
