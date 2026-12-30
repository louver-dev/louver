import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Ref from "effect/Ref";
import * as Semaphore from "effect/Semaphore";

/**
 * Lets callers at the same time share a `read`. Only one read runs at a time, and everybody who
 * calls while it runs shares the next one: its answer or its error, and the time that it takes.
 * Nobody gets an answer from a read that began before their call, so everybody sees what was saved
 * before they asked. It has no time limit of its own, so give the `read` one if it can hang.
 */
export const shareReads = Effect.fnUntraced(function* <A, E, R>(
  read: Effect.Effect<A, E, R>
) {
  const reading = yield* Semaphore.make(1);
  const next = yield* Ref.make(Option.none<Effect.Effect<A, E, R>>());

  const begin = Effect.yieldNow.pipe(
    Effect.andThen(Ref.set(next, Option.none())),
    Effect.andThen(read),
    Semaphore.withPermit(reading)
  );

  const join = Effect.fnUntraced(function* () {
    const own = yield* Effect.cached(begin);

    const shared = yield* Ref.modify(next, (waiting) => {
      const chosen = Option.getOrElse(waiting, () => own);

      return [chosen, Option.some(chosen)];
    });

    return yield* shared;
  });

  return { latest: join() };
});
