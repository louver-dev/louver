import type { EnvironmentId, ProjectId } from "@louver/contracts/id";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as PubSub from "effect/PubSub";
import * as RcRef from "effect/RcRef";
import type * as Scope from "effect/Scope";
import * as Stream from "effect/Stream";

import { Database } from "./database.ts";

/** Reports changes of projects and environments. The signal reaches the listeners in the same layer immediately, and those of other connections to the file, also of other processes, after about a second if the file is in WAL mode. */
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

const mayChange = (id: string) => (signal: string) =>
  signal === id || signal === everything;

/** `watchOthers` runs as long as somebody listens. It gets the effect that reports a possible change of everything. */
export const layerInProcess = (
  watchOthers: (
    publishGap: Effect.Effect<unknown>
  ) => Effect.Effect<void, never, Scope.Scope>
) =>
  Layer.effect(
    ChangeSignal,
    Effect.gen(function* () {
      const db = yield* Database;
      const signals = yield* PubSub.unbounded<string>();

      const watch = yield* RcRef.make({
        acquire: watchOthers(PubSub.publish(signals, everything)),
      });

      return {
        announce: (ids) => db.afterCommit(PubSub.publishAll(signals, ids)),
        changes: (id) =>
          Effect.gen(function* () {
            yield* RcRef.get(watch);

            const subscription = yield* PubSub.subscribe(signals);

            return Stream.fromSubscription(subscription).pipe(
              Stream.filter(mayChange(id)),
              Stream.prepend([everything]),
              Stream.as(undefined)
            );
          }).pipe(Stream.unwrap),
      };
    })
  );
