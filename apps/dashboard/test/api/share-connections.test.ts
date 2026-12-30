import { assert, describe, it } from "@effect/vitest";
import { LiveFlagsSchema } from "@louver/contracts/flag/live";
import { flagOf } from "@louver/contracts/test-overview";
import { Unauthorized } from "@louver/contracts/user/unauthorized";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Num from "effect/Number";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Ref from "effect/Ref";
import * as Stream from "effect/Stream";
import type * as UiRpc from "effect/ui/UiRpc";

import { liveItems } from "#dashboard/api/known-items.ts";
import { shareConnections } from "#dashboard/api/share-connections.ts";
import { WatchFlags } from "#dashboard/flags/queries/watch-flags.ts";
import {
  lost,
  open,
  pageOf,
  pass,
  project,
  setVisible,
} from "#test/setup/live-page.ts";

const listOf = (number: number) =>
  LiveFlagsSchema.cases.Snapshot.make({
    flags: [flagOf(number)],
    version: `${number}`,
  });

const serverWith = (
  after: Stream.Stream<never, Unauthorized | UiRpc.UiRpcError>,
  refusedFrom = Number.POSITIVE_INFINITY
) => {
  const connections = Ref.makeUnsafe(0);

  return pageOf({
    load: () => Effect.succeed(listOf(0)),
    watch: () =>
      Ref.updateAndGet(connections, Num.increment).pipe(
        Effect.filterOrFail(
          (number) => number < refusedFrom,
          () => new Unauthorized()
        ),
        Effect.map(listOf),
        Stream.fromEffect,
        Stream.concat(after)
      ),
  });
};

const lostAfterOneSecond = Effect.sleep("1 second").pipe(
  Effect.andThen(Effect.fail(lost)),
  Stream.fromEffect
);

const refused = Stream.fail(new Unauthorized());

const shown = Effect.map(WatchFlags.peek(project), (result) => ({
  isFailure: AsyncResult.isFailure(result),
  isReconnecting: result.waiting,
  names: Arr.map(
    AsyncResult.getOrElse(liveItems(result), Arr.empty),
    ({ name }) => name
  ),
}));

const showing = (name: string, isReconnecting = false) => ({
  isReconnecting,
  isFailure: false,
  names: [name],
});

describe(shareConnections, () => {
  it.effect("keeps the last flags while the connection is lost", () =>
    Effect.gen(function* () {
      yield* open;

      yield* pass("1 second");

      const whileLost = yield* shown;

      assert.deepStrictEqual(whileLost, showing("Flag 1", true));

      yield* pass("1200 millis");

      const afterReconnect = yield* shown;

      assert.deepStrictEqual(afterReconnect, showing("Flag 2"));
    }).pipe(Effect.provide(serverWith(lostAfterOneSecond)))
  );

  it.effect.each([
    { end: "the end of a stream", stream: Stream.empty },
    { end: "a stream that ends with an error", stream: refused },
  ])("connects again after $end", ({ stream }) =>
    Effect.gen(function* () {
      yield* open;

      const beforeReconnect = yield* shown;

      assert.deepStrictEqual(beforeReconnect, showing("Flag 1"));

      yield* pass("1 second");

      const afterReconnect = yield* shown;

      assert.deepStrictEqual(afterReconnect, showing("Flag 2"));
    }).pipe(Effect.provide(serverWith(stream)))
  );

  it.effect("fails when the server refuses the next connection too", () =>
    Effect.gen(function* () {
      yield* open;

      yield* pass("1 second");

      const { isFailure } = yield* shown;

      assert.isTrue(isFailure);
    }).pipe(Effect.provide(serverWith(refused, 2)))
  );

  it.effect("is only connected while the page is visible", () =>
    Effect.gen(function* () {
      yield* open;

      yield* setVisible(false);

      yield* pass("5 minutes");

      const whileHidden = yield* shown;

      assert.deepStrictEqual(whileHidden, showing("Flag 1"));

      yield* setVisible(true);

      yield* pass(0);

      const visibleAgain = yield* shown;

      assert.deepStrictEqual(visibleAgain, showing("Flag 2"));
    }).pipe(Effect.provide(serverWith(Stream.never)))
  );

  it.effect("fails when the first connection fails", () =>
    Effect.gen(function* () {
      yield* open;

      const { isFailure } = yield* shown;

      assert.isTrue(isFailure);
    }).pipe(
      Effect.provide(
        pageOf({
          load: () => Effect.fail(lost),
          watch: () => Stream.never,
        })
      )
    )
  );
});
