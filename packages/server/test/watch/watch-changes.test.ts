import { assert, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Num from "effect/Number";
import * as Ref from "effect/Ref";
import * as TestClock from "effect/testing/TestClock";

import { retryRead } from "../../src/watch/watch-changes.ts";

it.effect("a read without an answer runs again", () =>
  Effect.gen(function* () {
    const reads = yield* Ref.make(0);

    const reader = yield* Ref.updateAndGet(reads, Num.increment).pipe(
      Effect.tap((read) => (read === 1 ? Effect.never : Effect.void)),
      retryRead,
      Effect.forkChild
    );

    yield* TestClock.adjust("61 seconds");

    const answered = yield* Fiber.join(reader);

    assert.strictEqual(answered, 2);
  })
);

it.effect("a read can wait 55 seconds for a busy database", () =>
  Effect.gen(function* () {
    const reader = yield* Effect.succeed("answer").pipe(
      Effect.delay("55 seconds"),
      retryRead,
      Effect.forkChild
    );

    yield* TestClock.adjust("55 seconds");

    const answer = yield* Fiber.join(reader);

    assert.strictEqual(answer, "answer");
  })
);
