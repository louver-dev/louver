import type { EnvironmentId, ProjectId } from "@louver/contracts/id";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as PubSub from "effect/PubSub";
import * as RcRef from "effect/RcRef";
import type * as Scope from "effect/Scope";
import * as Stream from "effect/Stream";

import { Database } from "./database.ts";

/** Reports changes of projects and environments. On Postgres, the signal reaches all processes that use the database. On SQLite, it reaches the listeners in the same layer immediately, and those of other processes after about a second if the file is in WAL mode. */
export class ChangeSignal extends Context.Service<
  ChangeSignal,
  {
    /** Call this in the transaction that makes the change. Louver sends the signal after the commit. */
    readonly announce: (
      ids: readonly (EnvironmentId | ProjectId)[]
    ) => Effect.Effect<void>;
    /** Emits once at the start and then after each possible change. Signals can get lost, so also read the project or environment at regular intervals. */
    readonly changes: (id: EnvironmentId | ProjectId) => Stream.Stream<void>;
  }
>()("@louver/db/change-signal/ChangeSignal") {}

const everything = "everything";

export const signalsInProcess = Effect.gen(function* () {
  const signals = yield* PubSub.unbounded<string>();

  return {
    changes: (id: EnvironmentId | ProjectId) =>
      signals.pipe(
        PubSub.subscribe,
        Effect.map((subscription) =>
          Stream.fromSubscription(subscription).pipe(
            Stream.filter((signal) => signal === id || signal === everything),
            Stream.prepend([everything]),
            Stream.as(undefined)
          )
        ),
        Stream.unwrap
      ),
    publish: (ids: readonly string[]) => PubSub.publishAll(signals, ids),
    publishGap: PubSub.publish(signals, everything),
  };
});

/** `watchOthers` runs as long as somebody listens. It gets the effect that reports a possible change of everything. */
export const layerInProcess = (
  watchOthers: (
    publishGap: Effect.Effect<unknown>
  ) => Effect.Effect<void, never, Scope.Scope>
) =>
  Layer.effect(
    ChangeSignal,
    Effect.gen(function* () {
      const { afterCommit } = yield* Database;
      const { changes, publish, publishGap } = yield* signalsInProcess;
      const watch = yield* RcRef.make({ acquire: watchOthers(publishGap) });

      return {
        announce: (ids) => afterCommit(publish(ids)),
        changes: (id) =>
          watch.pipe(RcRef.get, Effect.as(changes(id)), Stream.unwrap),
      };
    })
  );
