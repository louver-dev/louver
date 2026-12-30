import { assert, expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Fiber from "effect/Fiber";
import * as Num from "effect/Number";
import * as Queue from "effect/Queue";
import * as Ref from "effect/Ref";
import { createTrace } from "vitest-spock";

import { shareReads } from "../../src/watch/share-reads.ts";

const heldReads = Effect.gen(function* () {
  const saved = yield* Ref.make(0);
  const begun = yield* Queue.unbounded<number>();
  const ends = yield* Queue.unbounded<undefined>();

  const { latest } = yield* shareReads(
    Effect.gen(function* () {
      const found = yield* Ref.get(saved);

      yield* Queue.offer(begun, found);

      yield* Queue.take(ends);

      return found;
    })
  );

  return {
    ask: Effect.forkChild(latest, { startImmediately: true }),
    begin: Queue.take(begun),
    end: Queue.offer(ends, undefined),
    save: Ref.updateAndGet(saved, Num.increment),
  };
});

it.effect("callers share the next read, as in the model", () =>
  Effect.gen(function* () {
    const { ask, begin, end, save } = yield* heldReads;

    const trace = createTrace({
      answers: { ann: 0, bob: 0, cem: 0 },
      found: 0,
      is_reading: false,
      saved: 0,
    });

    trace.step("save", { saved: yield* save });

    const ann = yield* ask;

    trace.step("ask", ["ann"], {});

    trace.step("begin", { found: yield* begin, is_reading: true });

    trace.step("save", { saved: yield* save });

    const bob = yield* ask;
    const cem = yield* ask;

    trace.step("ask", ["bob"], {}).step("ask", ["cem"], {});

    yield* end;

    const first = { ann: yield* Fiber.join(ann), bob: 0, cem: 0 };

    trace.step("end", { answers: first, is_reading: false });

    trace.step("begin", { found: yield* begin, is_reading: true });

    yield* end;

    trace.step("end", {
      answers: {
        ...first,
        bob: yield* Fiber.join(bob),
        cem: yield* Fiber.join(cem),
      },
      is_reading: false,
    });

    yield* Effect.promise(() =>
      expect(trace).toConformTo("spec/shared-reads.spock", {
        maxStutters: 0,
        model: "waits",
        requireActions: ["ask", "begin", "end", "save"],
        requireFields: ["answers", "found", "is_reading", "saved"],
      })
    );
  })
);

it.effect("a caller who leaves takes the read from nobody", () =>
  Effect.gen(function* () {
    const { ask, begin, end } = yield* heldReads;

    const leaving = yield* ask;
    const staying = yield* ask;

    yield* begin;

    yield* Fiber.interrupt(leaving);

    yield* end;

    const answer = yield* Fiber.await(staying);

    assert.deepStrictEqual(answer, Exit.succeed(0));
  })
);
