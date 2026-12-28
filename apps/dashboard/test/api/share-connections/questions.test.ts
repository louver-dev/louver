import { assert, describe, it } from "@effect/vitest";
import { LiveFlagsSchema } from "@louver/contracts/flag/live";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Num from "effect/Number";
import * as Random from "effect/Random";
import * as Ref from "effect/Ref";
import * as Stream from "effect/Stream";
import * as TestClock from "effect/testing/TestClock";
import * as TestQuery from "effect/ui/testing/TestQuery";

import { bakery, kiosk } from "../../setup/kiosk.ts";
import {
  followOn,
  lost,
  open,
  openSegments,
  pageOf,
  pass,
  project,
  setVisible,
} from "../../setup/live-page.ts";
import {
  recordingServer,
  snapshots,
  unchanged,
} from "../../setup/louver/live-server.ts";

describe("what a page asks the server", () => {
  it.effect("does not load a part again after a sign of life", () => {
    const { loads, server } = recordingServer();

    const signOfLife = LiveFlagsSchema.cases.Changed.make({
      deleted: [],
      flags: [],
    });

    return Effect.gen(function* () {
      yield* open;

      yield* pass("1 second");

      const loaded = yield* Ref.get(loads);

      assert.deepStrictEqual(loaded, ["flags"]);
    }).pipe(
      Effect.provide(
        pageOf({ ...server, watch: () => Stream.make(signOfLife) })
      )
    );
  });

  it.effect("tries again when the page already knows flags", () =>
    Effect.gen(function* () {
      const attempts = yield* Ref.make(0);

      const { start } = yield* followOn({
        load: () => Effect.never,
        watch: () =>
          Ref.updateAndGet(attempts, Num.increment).pipe(
            Effect.andThen(Effect.fail(lost)),
            Stream.fromEffect
          ),
      });

      const { fiber } = yield* start({
        ...project,
        part: "flags",
        version: "known",
      });

      yield* pass(0);

      yield* pass("1200 millis");

      const tried = yield* Ref.get(attempts);

      assert.strictEqual(tried, 2);

      assert.isUndefined(fiber.pollUnsafe());
    }).pipe(Effect.provide(TestQuery.layer()))
  );

  it.effect.each([
    { after: "800 millis", before: "790 millis", random: 0 },
    { after: "1200 millis", before: "1190 millis", random: 1 },
  ] as const)(
    "connects again $after later when the random value is $random",
    ({ before, random }) =>
      Effect.gen(function* () {
        const attempts = yield* Ref.make(0);

        const { start } = yield* followOn({
          load: () => Effect.never,
          watch: () =>
            Ref.update(attempts, Num.increment).pipe(
              Effect.andThen(Effect.fail(lost)),
              Stream.fromEffect
            ),
        });

        yield* start({ ...project, part: "flags", version: "known" });

        yield* pass(0);

        yield* TestClock.adjust(before);

        const early = yield* Ref.get(attempts);

        yield* pass("10 millis");

        const later = yield* Ref.get(attempts);

        assert.deepStrictEqual([early, later], [1, 2]);
      }).pipe(
        Effect.provide(TestQuery.layer()),
        Effect.provideService(Random.Random, {
          nextDoubleUnsafe: () => random,
          nextIntUnsafe: () => random,
        })
      )
  );

  it.effect("has one connection for all parts, and says what it knows", () => {
    const { connected, loads, requests, server } = recordingServer();

    return Effect.gen(function* () {
      yield* open;

      yield* openSegments;

      yield* setVisible(false);

      yield* pass(0);

      yield* setVisible(true);

      yield* pass(0);

      const flags = { part: "flags" as const, version: "first flags" };
      const segments = { part: "segments" as const, version: "no segments" };

      const asked = yield* Ref.get(requests);

      assert.deepStrictEqual(asked, [
        [flags],
        [flags, segments],
        [flags, segments],
      ]);

      const loaded = yield* Ref.get(loads);

      assert.deepStrictEqual(loaded, ["flags", "segments"]);

      const openConnections = yield* Ref.get(connected);

      assert.strictEqual(openConnections, 1);
    }).pipe(Effect.provide(pageOf(server)));
  });

  it.effect.each([
    {
      asked: { version: "first flags" },
      event: unchanged.flags,
      versions: ["first flags", "first flags"],
    },
    {
      asked: {},
      event: snapshots.flags,
      versions: ["first flags", "other flags"],
    },
  ])(
    "asks once for a part that two follow with $versions",
    ({ asked, event, versions }) =>
      Effect.gen(function* () {
        const { requests, server } = recordingServer();
        const { start } = yield* followOn(server);

        const followers = yield* Effect.forEach(
          versions,
          (version) => start({ ...project, part: "flags", version }),
          { concurrency: 1 }
        );

        yield* pass(0);

        const all = yield* Ref.get(requests);

        assert.deepStrictEqual(all, [[{ ...asked, part: "flags" }]]);

        const received = yield* Effect.forEach(
          followers,
          (follower) => Ref.get(follower.received),
          { concurrency: 1 }
        );

        assert.deepStrictEqual(received, [[event], [event]]);
      }).pipe(Effect.provide(TestQuery.layer()))
  );

  it.effect("stays connected until nobody follows a part any more", () =>
    Effect.gen(function* () {
      const { connected, requests, server } = recordingServer();
      const { start } = yield* followOn(server);

      const flags = yield* start({
        ...project,
        part: "flags",
        version: "first flags",
      });

      const segments = yield* start({
        ...project,
        part: "segments",
        version: "no segments",
      });

      yield* pass(0);

      const before = yield* Ref.get(requests);

      yield* Fiber.interrupt(flags.fiber);

      yield* pass("1 second");

      const askedAfterFlagsLeft = yield* Ref.get(requests);

      assert.deepStrictEqual(askedAfterFlagsLeft, before);

      const openForSegments = yield* Ref.get(connected);

      assert.strictEqual(openForSegments, 1);

      yield* Fiber.interrupt(segments.fiber);

      yield* pass("1 second");

      const openForNobody = yield* Ref.get(connected);

      assert.strictEqual(openForNobody, 0);
    }).pipe(Effect.provide(TestQuery.layer()))
  );

  it.effect("leaves one project and keeps the connection of the other", () =>
    Effect.gen(function* () {
      const { connected, requests, server } = recordingServer();
      const { start } = yield* followOn(server);

      const flags = { part: "flags" as const, version: "first flags" };
      const left = yield* start({ ...flags, projectId: kiosk.id });

      yield* pass(0);

      yield* start({ ...flags, projectId: bakery.id });

      yield* pass(0);

      yield* Fiber.interrupt(left.fiber);

      yield* pass("1 second");

      const openForBakery = yield* Ref.get(connected);

      assert.strictEqual(openForBakery, 1);

      const asked = yield* Ref.get(requests);

      assert.lengthOf(asked, 2);
    }).pipe(Effect.provide(TestQuery.layer()))
  );
});
