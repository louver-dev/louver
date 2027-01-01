import { assert, describe, it } from "@effect/vitest";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Fiber from "effect/Fiber";
import * as Record from "effect/Record";
import * as Scope from "effect/Scope";
import * as Str from "effect/String";
import * as TestClock from "effect/testing/TestClock";

import { checkout, color, startServer } from "#test/setup/app.ts";
import { passSeconds } from "#test/setup/louver-server.ts";
import type { Shop } from "#test/setup/sdk-shop.ts";
import { deleteKeys, openShop } from "#test/setup/sdk-shop.ts";
import { askForFlags, askForRules, eventsOf } from "#test/setup/sdk.ts";

const oneAfterTheOther = { concurrency: 1 } as const;

describe("the answer to an SDK", () => {
  it.effect("never has a secret, a hash, a name or a description", () =>
    Effect.gen(function* () {
      const { database, handler, keys, people } = yield* openShop;

      yield* people.changeFlag(checkout, (flag) => ({
        ...flag,
        clientSide: true,
        description: "Hidden text",
        maintainer: "Hidden person",
        name: "Hidden name",
        tags: ["Hidden tag"],
      }));

      const answers = yield* Effect.all(
        [handler(askForFlags(keys.client)), handler(askForRules(keys.server))],
        oneAfterTheOther
      );

      const sent = yield* Effect.forEach(
        answers,
        (answer) => eventsOf(answer).next,
        oneAfterTheOther
      );

      const saved = yield* database.load;

      const hashes = Arr.map(
        Record.values(saved?.sdkKeys ?? {}),
        ({ hash }) => hash
      );

      const secrets = [
        ...hashes,
        keys.client,
        keys.server,
        "Hidden",
        "sdkKeys",
      ];

      assert.lengthOf(secrets, 6);

      for (const text of sent) {
        assert.include(text, '"checkout"');

        assert.isFalse(
          Arr.some(secrets, (secret) => Str.includes(secret)(text))
        );
      }
    })
  );

  it.effect("ends when somebody deletes the key", () =>
    Effect.gen(function* () {
      const { handler, keys, people } = yield* openShop;
      const answer = yield* handler(askForFlags(keys.client));
      const { next } = eventsOf(answer);

      yield* next;

      yield* deleteKeys(people);

      const last = yield* next;

      assert.strictEqual(last, "the end");
    })
  );

  it.effect(
    "has a sign of life after 8 quiet seconds, and then the next change",
    () =>
      Effect.gen(function* () {
        const { handler, keys, people } = yield* openShop;
        const answer = yield* handler(askForRules(keys.server));
        const { leave, next } = eventsOf(answer);

        yield* next;

        const second = yield* Effect.forkChild(next);

        yield* passSeconds(7);

        assert.isUndefined(second.pollUnsafe());

        yield* passSeconds(1);

        assert.isDefined(second.pollUnsafe());

        const event = yield* Fiber.join(second);

        assert.strictEqual(event, ": keepalive\n\n");

        yield* people.turnOn(checkout);

        const change = yield* next;

        assert.include(change, '"checkout"');

        yield* leave;
      })
  );

  it.effect("has a sign of life also while flags change that it hides", () =>
    Effect.gen(function* () {
      const { handler, keys, people } = yield* openShop;
      const answer = yield* handler(askForFlags(keys.client));
      const { leave, next } = eventsOf(answer);

      yield* next;

      const second = yield* Effect.forkChild(next);

      yield* passSeconds(5);

      yield* people.turnOn(checkout);

      yield* passSeconds(3);

      assert.isDefined(second.pollUnsafe());

      const event = yield* Fiber.join(second);

      assert.strictEqual(event, ": keepalive\n\n");

      yield* leave;
    })
  );

  it.effect(
    "has the changes of other processes, until the last reader leaves",
    () =>
      Effect.gen(function* () {
        const { database, keys, loads, people } = yield* openShop;
        const { handler } = yield* startServer(database);

        const answers = yield* Effect.all(
          [
            handler(askForRules(keys.server)),
            handler(askForRules(keys.server)),
          ],
          oneAfterTheOther
        );

        const readers = Arr.map(answers, (answer) => eventsOf(answer));

        const readAll = Effect.forEach(
          readers,
          ({ next }) => next,
          oneAfterTheOther
        );

        yield* readAll;

        yield* people.turnOn(checkout);

        yield* passSeconds(5);

        const events = yield* readAll;

        for (const event of events) {
          assert.include(event, '"checkout"');
        }

        yield* Effect.forEach(readers, ({ leave }) => leave, oneAfterTheOther);

        const before = loads();

        yield* passSeconds(60);

        assert.deepStrictEqual([before, loads()], [2, 2]);
      })
  );

  it.effect("ends with the layer", () =>
    Effect.gen(function* () {
      const { database, keys } = yield* openShop;
      const scope = yield* Scope.make();

      const { handler } = yield* startServer(database).pipe(
        Scope.provide(scope)
      );

      const answer = yield* handler(askForFlags(keys.client));
      const { next } = eventsOf(answer);

      yield* next;

      yield* Scope.close(scope, Exit.void);

      const last = yield* next;

      assert.strictEqual(last, "the end");
    })
  );

  it.effect.each([
    {
      end: ({ people }: Shop) => deleteKeys(people),
      when: "somebody deletes the key",
    },
    {
      end: (_: Shop, scope: Scope.Closeable) => Scope.close(scope, Exit.void),
      when: "the layer ends",
    },
  ])("leaves nothing running if nobody reads it and $when", ({ end }) =>
    Effect.gen(function* () {
      const shop = yield* openShop;
      const scope = yield* Scope.make();

      const { handler } = yield* startServer(shop.database, {
        refreshSeconds: 1,
      }).pipe(Scope.provide(scope));

      const answer = yield* handler(askForRules(shop.keys.server));
      const { next } = eventsOf(answer);

      yield* next;

      yield* Effect.forEach(
        ["red", "green", "blue", "grey"],
        (value) =>
          shop.people
            .serve(color, value, { replace: true })
            .pipe(Effect.andThen(passSeconds(2))),
        oneAfterTheOther
      );

      yield* end(shop, scope);

      yield* passSeconds(2);

      const waiting = yield* TestClock.testClockWith((clock) =>
        Effect.sync(() => clock.stateUnsafe().sleeps)
      );

      assert.deepStrictEqual(waiting, []);
    })
  );
});
