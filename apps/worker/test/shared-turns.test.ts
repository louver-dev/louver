import { assert, it } from "@effect/vitest";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";

import { SharedTurns } from "#worker/shared-turns.ts";

it.live("a thousand waiting requests need one timer", () =>
  Effect.gen(function* () {
    const context = yield* Effect.context();

    const requests = Arr.makeBy(1000, (index) =>
      Effect.yieldNow.pipe(Effect.as(index), Effect.runForkWith(context))
    );

    const timers = Arr.filter(
      process.getActiveResourcesInfo(),
      (resource) => resource === "Immediate"
    );

    const finished = yield* Fiber.joinAll(requests);

    assert.isAtMost(timers.length, 2);

    assert.lengthOf(finished, 1000);
  }).pipe(Effect.provide(SharedTurns))
);
