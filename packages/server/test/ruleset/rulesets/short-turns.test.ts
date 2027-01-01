import { assert, describe, it } from "@effect/vitest";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";

import { shortTurns } from "#test/setup/trace.ts";

const orderOfSteps = Effect.gen(function* () {
  const order: string[] = [];

  const takeThreeSteps = (fiber: string) =>
    Effect.sync(() => order.push(fiber)).pipe(Effect.repeat({ times: 2 }));

  yield* Effect.all([takeThreeSteps("a"), takeThreeSteps("b")], {
    concurrency: "unbounded",
  });

  return Arr.join(order, "");
});

describe("Short turns", () => {
  it.effect("let a fiber run before another one has to wait", () =>
    Effect.gen(function* () {
      const usual = yield* orderOfSteps;
      const mixed = yield* Effect.provide(orderOfSteps, shortTurns);

      assert.strictEqual(usual, "aaabbb");

      assert.match(mixed, /ab+a/u);
    })
  );
});
