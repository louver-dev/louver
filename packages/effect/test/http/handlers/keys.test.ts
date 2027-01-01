import { assert, describe, it } from "@effect/vitest";
import type { SavedFlags } from "@louver/core/saved";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as HttpStatus from "effect/http/HttpStatus";

import { checkout, createMemory, startServer } from "#test/setup/app.ts";
import { passSeconds } from "#test/setup/louver-server.ts";
import { deleteKeys, openShop } from "#test/setup/sdk-shop.ts";
import {
  askForFlags,
  createKeys,
  eventsOf,
  requestTo,
} from "#test/setup/sdk.ts";

describe("an SDK key", () => {
  it.effect("works at once if another process created it", () =>
    Effect.gen(function* () {
      const { database, keys } = yield* openShop;
      const other = yield* startServer(database, { refreshSeconds: 3600 });

      yield* other.get(checkout);

      const { client } = yield* createKeys(
        (yield* startServer(database)).as({ id: "1", role: "admin" })
      );

      const { status } = yield* other.handler(askForFlags(client));

      assert.notStrictEqual(client, keys.client);

      assert.strictEqual(status, HttpStatus.fromLiteral("Ok"));
    })
  );

  it.effect("is rejected if another process deleted it long ago", () =>
    Effect.gen(function* () {
      const { database, keys, people } = yield* openShop;
      const { get, handler } = yield* startServer(database);

      yield* get(checkout);

      yield* deleteKeys(people);

      yield* passSeconds(120, 60);

      const { status } = yield* handler(askForFlags(keys.client));

      assert.strictEqual(status, HttpStatus.fromLiteral("Unauthorized"));
    })
  );

  it.effect.each<{
    readonly how: string;
    readonly load: (
      old: SavedFlags | undefined
    ) => Effect.Effect<SavedFlags | undefined, string>;
  }>([
    { how: "fails", load: () => Effect.fail("The database is down") },
    { how: "does not answer", load: () => Effect.never },
    {
      how: "has older flags, as a replica that is late",
      load: (old) => Effect.succeed(old),
    },
  ])("that is new is not rejected while `load` $how", ({ load }) =>
    Effect.gen(function* () {
      const { database } = createMemory();
      const { as } = yield* startServer(database);
      const people = as({ id: "1", role: "admin" });
      const old = yield* createKeys(people);
      const before = yield* database.load;

      yield* people.turnOn(checkout);

      let isLate = false;

      const other = yield* startServer({
        ...database,
        load: Effect.suspend(() => (isLate ? load(before) : database.load)),
      });

      yield* other.handler(askForFlags(old.client));

      isLate = true;

      const { client } = yield* createKeys(people);

      const answer = yield* Effect.forkChild(
        other.handler(askForFlags(client))
      );

      yield* passSeconds(6);

      const { status } = yield* Fiber.join(answer);

      assert.strictEqual(status, HttpStatus.fromLiteral("ServiceUnavailable"));
    })
  );

  it.effect("can stand after `bearer` in any case", () =>
    Effect.gen(function* () {
      const { handler, keys } = yield* openShop;

      const answer = yield* handler(
        requestTo("rulesets?v=1", {
          headers: { authorization: `bearer ${keys.server}` },
        })
      );

      yield* eventsOf(answer).leave;

      assert.strictEqual(answer.status, HttpStatus.fromLiteral("Ok"));
    })
  );

  it.effect("is not looked up if it cannot be one", () =>
    Effect.gen(function* () {
      const { database, loads } = yield* openShop;
      const { handler } = yield* startServer(database);

      yield* handler(askForFlags("my key"));

      assert.strictEqual(loads(), 0);
    })
  );
});
