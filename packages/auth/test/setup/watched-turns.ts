import * as Context from "effect/Context";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Queue from "effect/Queue";

import {
  PasswordTurns,
  onePasswordAtATime,
} from "../../src/user/password-turns.ts";

type Step = "came" | "left";

/** One password at a time, in a queue that tells a test when a password comes and when its request leaves. `hold` takes a turn that ends with the returned gate. */
export class WatchedTurns extends Context.Service<WatchedTurns>()(
  "@louver/auth/test/setup/watched-turns/WatchedTurns",
  {
    make: Effect.gen(function* () {
      const steps = yield* Queue.unbounded<Step>();
      const takeTurn = yield* PasswordTurns;
      const nextStep = Queue.take(steps);

      const watchedTurn = <A>(hash: Effect.Effect<A>) =>
        Queue.offer(steps, "came").pipe(
          Effect.andThen(takeTurn(hash)),
          Effect.onInterrupt(() => Queue.offer(steps, "left"))
        );

      const hold = Deferred.make().pipe(
        Effect.tap((gate) =>
          gate.pipe(Deferred.await, watchedTurn, Effect.forkChild)
        ),
        Effect.tap(nextStep)
      );

      return {
        hold,
        nextStep,
        forgetSteps: Queue.clear(steps),
        takeTurn: watchedTurn,
      };
    }),
  }
) {
  static readonly layer = WatchedTurns.pipe(
    Effect.map(({ takeTurn }) => takeTurn),
    Layer.effect(PasswordTurns),
    Layer.provideMerge(Layer.effect(WatchedTurns, WatchedTurns.make)),
    Layer.provide(onePasswordAtATime)
  );
}
