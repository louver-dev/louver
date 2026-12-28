import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Fn from "effect/Function";
import * as Layer from "effect/Layer";
import * as Semaphore from "effect/Semaphore";

/** Runs a hash when it is its turn. Without `onePasswordAtATime`, that is at once. */
export const PasswordTurns = Context.Reference<
  <A>(hash: Effect.Effect<A>) => Effect.Effect<A>
>("@louver/auth/user/password-turns/PasswordTurns", {
  defaultValue: () => Fn.identity,
});

/** Hashes one password at a time. After each, waiting requests run before the next password. A request needs several turns to finish, so one turn is not enough. A hash that started runs to its end, because nobody can stop it. Use it where a hash stops everything else, as in workerd. Node and Bun hash on other threads and do not need it. */
export const onePasswordAtATime = Layer.effect(
  PasswordTurns,
  Effect.gen(function* () {
    const scope = yield* Effect.scope;
    const turn = yield* Semaphore.make(1);

    const letOthersRun = Effect.yieldNow.pipe(
      Effect.repeat({ times: 10 }),
      Effect.andThen(Semaphore.release(turn, 1)),
      Effect.forkIn(scope)
    );

    const takeTurn = Effect.acquireRelease(
      Semaphore.take(turn, 1),
      () => letOthersRun,
      { interruptible: true }
    );

    return (hash) =>
      takeTurn.pipe(
        Effect.andThen(Effect.uninterruptible(hash)),
        Effect.scoped
      );
  })
);
