import { assert, describe, it } from "@effect/vitest";
import { LiveFlagsSchema } from "@louver/contracts/flag/live";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Num from "effect/Number";
import * as Option from "effect/Option";
import * as Random from "effect/Random";
import * as Ref from "effect/Ref";
import * as Stream from "effect/Stream";
import * as TestClock from "effect/testing/TestClock";
import * as TestQuery from "effect/ui/testing/TestQuery";

import { bakery, kiosk } from "#test/setup/kiosk.ts";
import {
  followOn,
  lost,
  open,
  openVersion,
  pageOf,
  pass,
  project,
  setVisible,
} from "#test/setup/live-page.ts";
import {
  allSegments,
  recordingServer,
  unchanged,
} from "#test/setup/louver/live-server.ts";

describe("what a page asks the server", () => {
  it.effect("does not load a part again after a sign of life", () => {
    const { loads, server } = recordingServer();

    const signOfLife = LiveFlagsSchema.cases.SignOfLife.make({});

    return Effect.gen(function* () {
      yield* open;

      yield* pass("1 second");

      const loaded = yield* Ref.get(loads);

      assert.deepStrictEqual(loaded, ["segments"]);
    }).pipe(
      Effect.provide(
        pageOf({ ...server, watch: () => Stream.make(signOfLife) })
      )
    );
  });

  it.effect("tries again when the page already knows segments", () =>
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
        part: "segments",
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

        yield* start({ ...project, part: "segments", version: "known" });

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

      yield* openVersion;

      yield* setVisible(false);

      yield* pass(0);

      yield* setVisible(true);

      yield* pass(0);

      const version = { part: "project" as const };

      const segments = {
        part: "segments" as const,
        version: "first segments",
      };

      const asked = yield* Ref.get(requests);

      assert.deepStrictEqual(asked, [
        [segments],
        [segments, version],
        [segments, { ...version, version: "first" }],
      ]);

      const loaded = yield* Ref.get(loads);

      assert.deepStrictEqual(loaded, ["segments"]);

      const openConnections = yield* Ref.get(connected);

      assert.strictEqual(openConnections, 1);
    }).pipe(Effect.provide(pageOf(server)));
  });

  it.effect.each([
    {
      asked: { version: "first segments" },
      event: unchanged,
      versions: ["first segments", "first segments"],
    },
    {
      asked: {},
      event: allSegments,
      versions: ["first segments", "other segments"],
    },
  ])(
    "asks once for a part that two follow with $versions",
    ({ asked, event, versions }) =>
      Effect.gen(function* () {
        const { requests, server } = recordingServer();
        const { start } = yield* followOn(server);

        const followers = yield* Effect.forEach(
          versions,
          (version) => start({ ...project, part: "segments", version }),
          { concurrency: 1 }
        );

        yield* pass(0);

        const all = yield* Ref.get(requests);

        assert.deepStrictEqual(all, [[{ ...asked, part: "segments" }]]);

        const received = yield* Effect.forEach(
          followers,
          (follower) => Ref.get(follower.received),
          { concurrency: 1 }
        );

        assert.deepStrictEqual(received, [[event], [event]]);
      }).pipe(Effect.provide(TestQuery.layer()))
  );
});

describe("what a page no longer needs", () => {
  it.effect("asks for no list any more that nobody follows", () =>
    Effect.gen(function* () {
      const { connected, requests, server } = recordingServer();
      const { followVersion, start } = yield* followOn(server);
      const segments = { part: "segments" as const, version: "first segments" };
      const version = { part: "project" as const };
      const { fiber } = yield* start({ ...project, ...segments });

      const following = yield* followVersion(project.projectId).pipe(
        Stream.runDrain,
        Effect.forkScoped
      );

      yield* pass(0);

      yield* Fiber.interrupt(fiber);

      yield* pass("1 second");

      const asked = yield* Ref.get(requests);

      assert.deepStrictEqual(asked, [
        [segments, version],
        [{ ...version, version: "first" }],
      ]);

      const openForVersion = yield* Ref.get(connected);

      assert.strictEqual(openForVersion, 1);

      yield* Fiber.interrupt(following);

      yield* pass("1 second");

      const openForNobody = yield* Ref.get(connected);

      assert.strictEqual(openForNobody, 0);
    }).pipe(Effect.provide(TestQuery.layer()))
  );

  it.effect(
    "leaves the version of a project out of the next connection, once nobody follows it",
    () =>
      Effect.gen(function* () {
        const { requests, server } = recordingServer();

        const { followVersion, start } = yield* followOn({
          ...server,
          watch: (question) =>
            server
              .watch(question)
              .pipe(Stream.interruptWhen(Effect.sleep("1 minute"))),
        });

        const segments = {
          part: "segments" as const,
          version: "first segments",
        };

        yield* start({ ...project, ...segments });

        const version = yield* followVersion(project.projectId).pipe(
          Stream.runDrain,
          Effect.forkScoped
        );

        yield* pass(0);

        yield* Fiber.interrupt(version);

        yield* pass("30 seconds");

        const whileOpen = yield* Ref.get(requests);

        assert.deepStrictEqual(
          Arr.last(whileOpen),
          Option.some([segments, { part: "project" as const }])
        );

        yield* pass("1 minute");

        const reconnected = yield* Ref.get(requests);

        assert.deepStrictEqual(Arr.last(reconnected), Option.some([segments]));
      }).pipe(Effect.provide(TestQuery.layer()))
  );

  it.effect("leaves one project and keeps the connection of the other", () =>
    Effect.gen(function* () {
      const { connected, requests, server } = recordingServer();
      const { start } = yield* followOn(server);

      const segments = {
        part: "segments" as const,
        version: "first segments",
      };

      const left = yield* start({ ...segments, projectId: kiosk.id });

      yield* pass(0);

      yield* start({ ...segments, projectId: bakery.id });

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
