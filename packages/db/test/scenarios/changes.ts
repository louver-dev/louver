import assert from "node:assert/strict";

import { eq } from "drizzle-orm";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Ref from "effect/Ref";
import * as Stream from "effect/Stream";

import { ChangeSignal } from "../../src/change-signal.ts";
import { Database } from "../../src/database.ts";
import { bumpVersion, createFlag, readVersion } from "./flag.ts";

export const changeScenarios = {
  "concurrent changes of one row wait for each other": Effect.gen(function* () {
    const { afterCommit, tables, transaction, update } = yield* Database;
    const flag = yield* createFlag;
    const signals = yield* Ref.make<readonly number[]>([]);

    const holdRow = update(tables.environments)
      .set({ projectId: flag.project })
      .where(eq(tables.environments.id, flag.environment));

    const raise = transaction(
      Effect.gen(function* () {
        yield* holdRow;

        const version = (yield* readVersion(flag)) ?? 0;
        const next = version + 1;

        yield* Effect.sleep("50 millis");

        yield* bumpVersion(flag, next);

        yield* afterCommit(Ref.update(signals, (sent) => [...sent, next]));
      })
    );

    yield* Effect.all([raise, raise], { concurrency: "unbounded" });

    const sentSignals = yield* Ref.get(signals);
    const lastVersion = yield* readVersion(flag);

    assert.deepEqual(sentSignals, [2, 3]);

    assert.equal(lastVersion, 3);
  }),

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
