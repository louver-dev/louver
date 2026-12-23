import type { EnvironmentId } from "@louver/contracts/id";
import { Context, Effect, Layer, PubSub, Stream } from "effect";

import { Database } from "#db/database.ts";

/** Tells which environments changed. On Postgres it reaches every process of the database, on SQLite only the listeners of the same layer. */
export class ChangeSignal extends Context.Service<
  ChangeSignal,
  {
    /** Belongs into the transaction of the change. Only its commit sends the signal. */
    readonly announce: (
      environmentIds: readonly EnvironmentId[]
    ) => Effect.Effect<void>;
    /** Emits at the start, and again whenever the environment may have changed since. A signal can get lost, so also read again from time to time. */
    readonly changes: (environmentId: EnvironmentId) => Stream.Stream<void>;
  }
>()("@louver/db/change-signal/ChangeSignal") {}

const everyEnvironment = "every environment";

/** Hands signals to the streams of this process. */
export const makeSignals = Effect.gen(function* () {
  const signals = yield* PubSub.unbounded<string>();

  return {
    changes: (environmentId: EnvironmentId) =>
      Stream.unwrap(
        Effect.map(PubSub.subscribe(signals), (subscription) =>
          Stream.fromSubscription(subscription).pipe(
            Stream.filter(
              (signal) =>
                signal === environmentId || signal === everyEnvironment
            ),
            Stream.prepend([everyEnvironment]),
            Stream.as(undefined)
          )
        )
      ),
    publish: (environmentIds: readonly string[]) =>
      PubSub.publishAll(signals, environmentIds),
    publishGap: PubSub.publish(signals, everyEnvironment),
  };
});

export const layerInProcess = Layer.effect(
  ChangeSignal,
  Effect.gen(function* () {
    const { afterCommit } = yield* Database;
    const { changes, publish } = yield* makeSignals;

    return {
      announce: (environmentIds) => afterCommit(publish(environmentIds)),
      changes,
    };
  })
);
