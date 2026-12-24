import type { EnvironmentId } from "@louver/contracts/id";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as PubSub from "effect/PubSub";
import * as Stream from "effect/Stream";

import { Database } from "./database.ts";

/** Reports changes of environments. On Postgres, the signal reaches all processes that use the database. On SQLite, it reaches only the listeners in the same layer. */
export class ChangeSignal extends Context.Service<
  ChangeSignal,
  {
    /** Call this in the transaction that makes the change. Louver sends the signal after the commit. */
    readonly announce: (
      environmentIds: readonly EnvironmentId[]
    ) => Effect.Effect<void>;
    /** Emits once at the start and then after each possible change. Signals can get lost, so also read the environment at regular intervals. */
    readonly changes: (environmentId: EnvironmentId) => Stream.Stream<void>;
  }
>()("@louver/db/change-signal/ChangeSignal") {}

const everyEnvironment = "every environment";

export const signalsInProcess = Effect.gen(function* () {
  const signals = yield* PubSub.unbounded<string>();

  return {
    changes: (environmentId: EnvironmentId) =>
      signals.pipe(
        PubSub.subscribe,
        Effect.map((subscription) =>
          Stream.fromSubscription(subscription).pipe(
            Stream.filter(
              (signal) =>
                signal === environmentId || signal === everyEnvironment
            ),
            Stream.prepend([everyEnvironment]),
            Stream.as(undefined)
          )
        ),
        Stream.unwrap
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
    const { changes, publish } = yield* signalsInProcess;

    return {
      announce: (environmentIds) => afterCommit(publish(environmentIds)),
      changes,
    };
  })
);
