import { assert, describe, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Fiber from "effect/Fiber";
import * as Scope from "effect/Scope";

import {
  checkout,
  color,
  createMemory,
  editor,
  startServer,
} from "#test/setup/app.ts";

const countConnections = () => {
  const { database } = createMemory();
  let open = 0;
  let taken = 0;

  const connect = Effect.acquireRelease(
    Effect.sync(() => {
      open += 1;

      taken += 1;
    }),
    () =>
      Effect.sync(() => {
        open -= 1;
      })
  );

  return {
    connections: () => ({ open, taken }),
    database: {
      load: Effect.andThen(connect, database.load),
      save: (...change: Parameters<typeof database.save>) =>
        Effect.andThen(connect, database.save(...change)),
    },
  };
};

describe("a connection that `load` and `save` take", () => {
  it.effect("goes back after each of them, and not with the layer", () =>
    Effect.gen(function* () {
      const { connections, database } = countConnections();
      const { as, get } = yield* startServer(database);

      yield* get(color);

      assert.deepStrictEqual(connections(), { open: 0, taken: 1 });

      yield* as(editor).turnOn(checkout);

      assert.deepStrictEqual(connections(), { open: 0, taken: 3 });
    })
  );

  it.effect("is not taken any more when the layer is closed", () =>
    Effect.gen(function* () {
      const { connections, database } = countConnections();
      const scope = yield* Scope.make();

      const { as, get, refresh } = yield* startServer(database).pipe(
        Scope.provide(scope)
      );

      yield* Scope.close(scope, Exit.void);

      const value = yield* get(color);

      yield* refresh;

      const change = yield* as(editor)
        .turnOn(checkout)
        .pipe(Effect.forkChild, Effect.flatMap(Fiber.await));

      assert.strictEqual(value, "grey");

      assert.isTrue(Exit.hasInterrupts(change));

      assert.deepStrictEqual(connections(), { open: 0, taken: 0 });
    })
  );
});
