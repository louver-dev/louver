import { assert, describe, it } from "@effect/vitest";
import { LiveFlagsSchema } from "@louver/contracts/flag/live";
import { Unauthorized } from "@louver/contracts/user/unauthorized";
import * as Arr from "effect/Array";
import type * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Num from "effect/Number";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Ref from "effect/Ref";
import * as Stream from "effect/Stream";
import * as TestClock from "effect/testing/TestClock";
import * as TestQuery from "effect/ui/testing/TestQuery";
import * as UiRpc from "effect/ui/UiRpc";

import { keepConnected } from "../../src/api/keep-connected.ts";
import { LiveClient } from "../../src/api/services/live-client.ts";
import { WatchFlags } from "../../src/flags/queries/watch-flags.ts";
import { kiosk } from "../setup/kiosk.ts";
import { flagOf } from "../setup/overview.ts";

const project = { projectId: kiosk.id };

const lost = new UiRpc.UiRpcError({ kind: "DecodeError" });

type Server = LiveClient["Service"]["watchFlags"];

const browserWith = (watchFlags: Server) =>
  Layer.merge(
    WatchFlags.layer.pipe(
      Layer.provide(Layer.succeed(LiveClient, { watchFlags }))
    ),
    TestQuery.layer()
  );

const serverWith = (
  after: Stream.Stream<never, Stream.Error<ReturnType<Server>>>,
  refusedFrom = Number.POSITIVE_INFINITY
) => {
  const connections = Ref.makeUnsafe(0);

  return browserWith(() =>
    Ref.updateAndGet(connections, Num.increment).pipe(
      Effect.filterOrFail(
        (number) => number < refusedFrom,
        () => new Unauthorized()
      ),
      Effect.map((number) =>
        LiveFlagsSchema.cases.Snapshot.make({ flags: [flagOf(number)] })
      ),
      Stream.fromEffect,
      Stream.concat(after)
    )
  );
};

const lostAfterOneSecond = Effect.sleep("1 second").pipe(
  Effect.andThen(Effect.fail(lost)),
  Stream.fromEffect
);

const refused = Stream.fail(new Unauthorized());

const pass = (duration: Duration.Input) =>
  TestClock.adjust(duration).pipe(
    Effect.andThen(Effect.repeat(TestClock.adjust("1 millis"), { times: 5 }))
  );

const open = WatchFlags.changes(project).pipe(
  Stream.runDrain,
  Effect.forkScoped,
  Effect.andThen(pass(0))
);

const shown = Effect.map(WatchFlags.peek(project), (result) => ({
  isFailure: AsyncResult.isFailure(result),
  isReconnecting: result.waiting,
  names: Arr.map(AsyncResult.getOrElse(result, Arr.empty), ({ name }) => name),
}));

const showing = (name: string, isReconnecting = false) => ({
  isReconnecting,
  isFailure: false,
  names: [name],
});

describe(keepConnected, () => {
  it.effect("keeps the last flags while the connection is lost", () =>
    Effect.gen(function* () {
      yield* open;

      yield* pass("1 second");

      assert.deepStrictEqual(yield* shown, showing("Flag 1", true));

      yield* pass("1 second");

      assert.deepStrictEqual(yield* shown, showing("Flag 2"));
    }).pipe(Effect.provide(serverWith(lostAfterOneSecond)))
  );

  it.effect("connects again when the server is silent", () =>
    Effect.gen(function* () {
      yield* open;

      yield* pass("30 seconds");

      assert.deepStrictEqual(yield* shown, showing("Flag 1"));

      yield* pass("5 seconds");

      assert.deepStrictEqual(yield* shown, showing("Flag 1", true));

      yield* pass("1 second");

      assert.deepStrictEqual(yield* shown, showing("Flag 2"));
    }).pipe(Effect.provide(serverWith(Stream.never)))
  );

  it.effect("connects again after the end of a stream", () =>
    Effect.gen(function* () {
      yield* open;

      assert.deepStrictEqual(yield* shown, showing("Flag 1"));

      yield* pass("1 second");

      assert.deepStrictEqual(yield* shown, showing("Flag 2"));
    }).pipe(Effect.provide(serverWith(Stream.empty)))
  );

  it.effect("connects again when the server ends a stream with an error", () =>
    Effect.gen(function* () {
      yield* open;

      assert.deepStrictEqual(yield* shown, showing("Flag 1"));

      yield* pass("1 second");

      assert.deepStrictEqual(yield* shown, showing("Flag 2"));
    }).pipe(Effect.provide(serverWith(refused)))
  );

  it.effect("fails when the server refuses the next connection too", () =>
    Effect.gen(function* () {
      yield* open;

      yield* pass("1 second");

      assert.isTrue((yield* shown).isFailure);
    }).pipe(Effect.provide(serverWith(refused, 2)))
  );

  it.effect("is only connected while the page is visible", () =>
    Effect.gen(function* () {
      yield* open;

      yield* TestQuery.setVisible(false);

      yield* pass("5 minutes");

      assert.deepStrictEqual(yield* shown, showing("Flag 1"));

      yield* TestQuery.setVisible(true);

      yield* pass(0);

      assert.deepStrictEqual(yield* shown, showing("Flag 2"));
    }).pipe(Effect.provide(serverWith(Stream.never)))
  );

  it.effect("fails when the first connection fails", () =>
    Effect.gen(function* () {
      yield* open;

      assert.isTrue((yield* shown).isFailure);
    }).pipe(Effect.provide(browserWith(() => Stream.fail(lost))))
  );
});
