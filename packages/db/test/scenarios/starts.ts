import assert from "node:assert/strict";

import * as Effect from "effect/Effect";
import type * as Layer from "effect/Layer";

import type { LouverDatabase } from "../../src/louver-database.ts";
import { createFlag, readVersion } from "./flag.ts";

export const startsTogetherAndAgain = <E, R>(
  start: Layer.Layer<LouverDatabase, E, R>
) => {
  const startAnd = Effect.provide(start, { local: true });

  return Effect.gen(function* () {
    const flags = yield* Effect.forEach([1, 2, 3], () => startAnd(createFlag), {
      concurrency: "unbounded",
    });

    const versions = yield* startAnd(
      Effect.forEach(flags, readVersion, { concurrency: 1 })
    );

    assert.deepEqual(versions, [1, 1, 1]);
  }).pipe(Effect.orDie);
};
