import { assert, describe, it } from "@effect/vitest";
import { ProjectNewsSchema } from "@louver/contracts/project/live";
import { Unauthorized } from "@louver/contracts/user/unauthorized";
import * as Effect from "effect/Effect";
import * as Num from "effect/Number";
import * as Option from "effect/Option";
import * as Random from "effect/Random";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Ref from "effect/Ref";
import * as Stream from "effect/Stream";
import * as TestClock from "effect/testing/TestClock";
import * as TestQuery from "effect/ui/testing/TestQuery";
import type * as UiRpc from "effect/ui/UiRpc";

import { followVersion } from "#dashboard/api/follow-version.ts";
import {
  lost,
  open,
  pageOf,
  pass,
  shownVersion,
} from "#test/setup/live-page.ts";

const { ProjectChanged, SignOfLife } = ProjectNewsSchema.cases;

const connectionWith = (
  after: Stream.Stream<never, Unauthorized | UiRpc.UiRpcError>,
  refusedFrom = Number.POSITIVE_INFINITY
) => {
  const connections = Ref.makeUnsafe(0);

  return Ref.updateAndGet(connections, Num.increment).pipe(
    Effect.filterOrFail(
      (number) => number < refusedFrom,
      () => new Unauthorized()
    ),
    Effect.map((number) => ProjectChanged.make({ version: `${number}` })),
    Stream.fromEffect,
    Stream.concat(after)
  );
};

const refused = Stream.fail(new Unauthorized());

const shown = Effect.map(shownVersion, (result) => ({
  isFailure: AsyncResult.isFailure(result),
  isReconnecting: result.waiting,
  version: AsyncResult.value(result).pipe(Option.getOrUndefined)?.version,
}));

const showing = (version: string | undefined, isReconnecting = false) => ({
  isReconnecting,
  version,
  isFailure: false,
});

describe(followVersion, () => {
  it.effect("keeps the last version while the connection is lost", () =>
    Effect.gen(function* () {
      yield* open;

      yield* pass("1 second");

      const whileLost = yield* shown;

      assert.deepStrictEqual(whileLost, showing("1", true));

      yield* pass("1200 millis");

      const afterReconnect = yield* shown;

      assert.deepStrictEqual(afterReconnect, showing("2"));
    }).pipe(
      Effect.provide(
        Effect.sleep("1 second").pipe(
          Effect.andThen(Effect.fail(lost)),
          Stream.fromEffect,
          connectionWith,
          pageOf
        )
      )
    )
  );

  it.effect.each([
    { end: "the end of a stream", stream: Stream.empty },
    { end: "a stream that ends with an error", stream: refused },
  ])("connects again after $end", ({ stream }) =>
    Effect.gen(function* () {
      yield* open;

      const beforeReconnect = yield* shown;

      assert.deepStrictEqual(beforeReconnect, showing("1"));

      yield* pass("1 second");

      const afterReconnect = yield* shown;

      assert.deepStrictEqual(afterReconnect, showing("2"));
    }).pipe(Effect.provide(stream.pipe(connectionWith, pageOf)))
  );

  it.effect("fails when the server refuses the next connection too", () =>
    Effect.gen(function* () {
      yield* open;

      yield* pass("1 second");

      const { isFailure } = yield* shown;

      assert.isTrue(isFailure);
    }).pipe(Effect.provide(pageOf(connectionWith(refused, 2))))
  );

  it.effect("is only connected while the page is visible", () =>
    Effect.gen(function* () {
      yield* open;

      yield* TestQuery.setVisible(false);

      yield* pass("5 minutes");

      const whileHidden = yield* shown;

      assert.deepStrictEqual(whileHidden, showing("1"));

      yield* TestQuery.setVisible(true);

      yield* pass(0);

      const visibleAgain = yield* shown;

      assert.deepStrictEqual(visibleAgain, showing("2"));
    }).pipe(Effect.provide(Stream.never.pipe(connectionWith, pageOf)))
  );

  it.effect("ends the connection of a page that nobody sees", () => {
    const isConnected = Ref.makeUnsafe(true);

    const connection = connectionWith(Stream.never).pipe(
      Stream.ensuring(Ref.set(isConnected, false))
    );

    return Effect.gen(function* () {
      yield* open;

      yield* TestQuery.setVisible(false);

      yield* pass(0);

      const isOpen = yield* Ref.get(isConnected);

      assert.isFalse(isOpen);
    }).pipe(Effect.provide(pageOf(connection)));
  });

  it.effect("has no version from a sign of life", () =>
    Effect.gen(function* () {
      yield* open;

      const alive = yield* shown;

      assert.deepStrictEqual(alive, showing(undefined));
    }).pipe(
      Effect.provide(
        Stream.make(SignOfLife.make({})).pipe(
          Stream.concat(Stream.never),
          pageOf
        )
      )
    )
  );

  it.effect.each([
    { after: "800 millis", before: "790 millis", random: 0 },
    { after: "1200 millis", before: "1190 millis", random: 1 },
  ] as const)(
    "connects again $after later when the random value is $random",
    ({ before, random }) => {
      const attempts = Ref.makeUnsafe(0);

      const connection = Ref.update(attempts, Num.increment).pipe(
        Effect.andThen(Effect.fail(lost)),
        Stream.fromEffect
      );

      return Effect.gen(function* () {
        yield* open;

        yield* TestClock.adjust(before);

        const early = yield* Ref.get(attempts);

        yield* pass("10 millis");

        const later = yield* Ref.get(attempts);

        assert.deepStrictEqual([early, later], [1, 2]);
      }).pipe(
        Effect.provide(pageOf(connection)),
        Effect.provideService(Random.Random, {
          nextDoubleUnsafe: () => random,
          nextIntUnsafe: () => random,
        })
      );
    }
  );
});
