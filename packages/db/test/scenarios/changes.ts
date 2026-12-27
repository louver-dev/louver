import assert from "node:assert/strict";

import * as Arr from "effect/Array";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Order from "effect/Order";
import * as Ref from "effect/Ref";
import * as Stream from "effect/Stream";

import { ChangeSignal } from "../../src/change-signal.ts";
import { Database } from "../../src/database.ts";
import { bumpVersion, createFlag, readVersion, saveConfig } from "./flag.ts";

export const changeScenarios = {
  "one of two concurrent changes wins and signals once": Effect.gen(
    function* () {
      const { afterCommit, transaction } = yield* Database;
      const flag = yield* createFlag;
      const signals = yield* Ref.make<readonly number[]>([]);

      const save = transaction(
        Effect.gen(function* () {
          const revision = yield* saveConfig(flag, 1);

          yield* afterCommit(
            Ref.update(signals, (sent) => [...sent, revision])
          );

          yield* Effect.sleep("50 millis");
        })
      ).pipe(
        Effect.as("saved"),
        Effect.catchTag("RevisionConflict", () => Effect.succeed("conflict"))
      );

      const outcomes = yield* Effect.all([save, save], {
        concurrency: "unbounded",
      });

      assert.deepEqual(Arr.sort(outcomes, Order.String), ["conflict", "saved"]);

      const sentSignals = yield* Ref.get(signals);

      assert.deepEqual(sentSignals, [2]);

      const savedVersion = yield* readVersion(flag);

      assert.equal(savedVersion, 2);
    }
  ),

  "a listener that reads after a signal sees the change": Effect.gen(
    function* () {
      const { announce, changes } = yield* ChangeSignal;
      const { transaction } = yield* Database;
      const flag = yield* createFlag;
      const isListening = yield* Deferred.make();

      const listener = yield* changes(flag.environment).pipe(
        Stream.mapEffect(() => readVersion(flag)),
        Stream.tap(() => Deferred.succeed(isListening, undefined)),
        Stream.takeUntil((version) => version === 2),
        Stream.runDrain,
        Effect.timeout("10 seconds"),
        Effect.orDie,
        Effect.forkChild
      );

      yield* Deferred.await(isListening);

      yield* transaction(
        announce([flag.environment]).pipe(
          Effect.andThen(bumpVersion(flag, 2)),
          Effect.andThen(Effect.sleep("50 millis"))
        )
      );

      yield* Fiber.join(listener);
    }
  ),
};
