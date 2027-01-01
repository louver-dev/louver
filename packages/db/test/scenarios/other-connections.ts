import assert from "node:assert/strict";

import * as Effect from "effect/Effect";
import type * as Layer from "effect/Layer";
import * as Queue from "effect/Queue";
import * as Stream from "effect/Stream";
import * as TestClock from "effect/testing/TestClock";

import { ChangeSignal } from "#db/change-signal.ts";
import type { LouverDatabase } from "#db/louver-database.ts";

import { createFlag } from "./flag.ts";

const listen = Effect.gen(function* () {
  const { changes } = yield* ChangeSignal;
  const { environment } = yield* createFlag;
  const signals = yield* Queue.unbounded<undefined>();

  yield* changes(environment).pipe(
    Stream.runForEach(() => Queue.offer(signals, undefined)),
    Effect.forkScoped
  );

  yield* Queue.take(signals);

  return signals;
});

const hearsChange = (signals: Queue.Queue<undefined>) =>
  Queue.take(signals).pipe(
    Effect.timeoutOrElse({
      duration: "3 seconds",
      orElse: () => Effect.die("The listener heard nothing"),
    }),
    TestClock.withLive
  );

const hearsNothingForAMinute = Effect.fnUntraced(function* (
  signals: Queue.Queue<undefined>
) {
  yield* TestClock.adjust("1 minute");

  const signalCount = yield* Queue.size(signals);

  assert.equal(signalCount, 0);
});

const onFileOf =
  <Services, E1, R1>(start: Layer.Layer<Services, E1, R1>) =>
  <A, E2, R2>(scenario: Effect.Effect<A, E2, R2>) =>
    scenario.pipe(
      Effect.scoped,
      Effect.provide(start, { local: true }),
      Effect.provide(TestClock.layer()),
      Effect.orDie
    );

/** Opens the file with two connections. A listener on one of them hears what the other one saves, also a minute later. */
export const hearsOtherConnections = <E, R>(
  start: Layer.Layer<ChangeSignal | LouverDatabase, E, R>
) =>
  Effect.gen(function* () {
    const signals = yield* listen;
    const saveElsewhere = Effect.provide(createFlag, start, { local: true });

    yield* Effect.replicateEffect(saveElsewhere, 3);

    yield* TestClock.adjust("1 second");

    yield* hearsChange(signals);

    yield* createFlag;

    yield* hearsNothingForAMinute(signals);

    yield* saveElsewhere;

    yield* TestClock.adjust("1 second");

    yield* hearsChange(signals);
  }).pipe(onFileOf(start));

/** Opens a file that is not in WAL mode with two connections. A check there could block the app, so a listener on one of them hears nothing from the other one. */
export const checksNoFileWithoutWal = <E, R>(
  start: Layer.Layer<ChangeSignal | LouverDatabase, E, R>
) =>
  Effect.gen(function* () {
    const signals = yield* listen;

    yield* Effect.provide(createFlag, start, { local: true });

    yield* hearsNothingForAMinute(signals);
  }).pipe(onFileOf(start));
