import { assert, describe, it } from "@effect/vitest";
import { LiveFlagsSchema } from "@louver/contracts/flag/live";
import type { ProjectNotFound } from "@louver/contracts/project/project";
import { Unauthorized } from "@louver/contracts/user/unauthorized";
import * as Arr from "effect/Array";
import type * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Layer from "effect/Layer";
import * as Num from "effect/Number";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Ref from "effect/Ref";
import * as Stream from "effect/Stream";
import * as TestClock from "effect/testing/TestClock";
import * as Query from "effect/ui/Query";
import * as TestQuery from "effect/ui/testing/TestQuery";
import * as UiRpc from "effect/ui/UiRpc";

import { liveItems } from "../../src/api/live-query.ts";
import { LiveClient } from "../../src/api/services/live-client.ts";
import { shareConnections } from "../../src/api/share-connections.ts";
import { WatchFlags } from "../../src/flags/queries/watch-flags.ts";
import { WatchSegments } from "../../src/projects/queries/watch-segments.ts";
import { bakery, kiosk } from "../setup/kiosk.ts";
import { recordingServer } from "../setup/louver/live-server.ts";
import { flagOf } from "../setup/overview.ts";

const project = { projectId: kiosk.id };

const lost = new UiRpc.UiRpcError({ kind: "DecodeError" });

const visibility = Query.makeSignal();

const setVisible = (isVisible: boolean) =>
  Effect.sync(() => {
    visibility.set(isVisible);
  });

type Server = Parameters<
  typeof shareConnections<ProjectNotFound | Unauthorized>
>[0];

const browserWith = (server: Server) =>
  Layer.mergeAll(WatchFlags.layer, WatchSegments.layer).pipe(
    Layer.provide(
      Layer.effect(
        LiveClient,
        Effect.gen(function* () {
          return { follow: yield* shareConnections(server) };
        })
      ).pipe(Layer.provide(Layer.succeed(Query.Visibility, visibility)))
    ),
    Layer.merge(TestQuery.layer())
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
        LiveFlagsSchema.cases.Snapshot.make({
          flags: [flagOf(number)],
          version: `${number}`,
        })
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

const watch = <A, E, R>(changes: Stream.Stream<A, E, R>) =>
  changes.pipe(Stream.runDrain, Effect.forkScoped, Effect.andThen(pass(0)));

const open = watch(WatchFlags.changes(project));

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

type Follow = Effect.Success<
  ReturnType<typeof shareConnections<ProjectNotFound | Unauthorized>>
>;

const start = (follow: Follow, followed: Parameters<Follow>[0]) =>
  follow(followed).pipe(Stream.runDrain, Effect.forkScoped);

describe(shareConnections, () => {
  it.effect("keeps the last flags while the connection is lost", () =>
    Effect.gen(function* () {
      yield* open;

      yield* pass("1 second");

      const whileLost = yield* shown;

      assert.deepStrictEqual(whileLost, showing("Flag 1", true));

      yield* pass("1 second");

      const afterReconnect = yield* shown;

      assert.deepStrictEqual(afterReconnect, showing("Flag 2"));
    }).pipe(Effect.provide(serverWith(lostAfterOneSecond)))
  );

  it.effect("connects again when the server is silent", () =>
    Effect.gen(function* () {
      yield* open;

      yield* pass("30 seconds");

      const whileSilent = yield* shown;

      assert.deepStrictEqual(whileSilent, showing("Flag 1"));

      yield* pass("5 seconds");

      const whileLost = yield* shown;

      assert.deepStrictEqual(whileLost, showing("Flag 1", true));

      yield* pass("1 second");

      const afterReconnect = yield* shown;

      assert.deepStrictEqual(afterReconnect, showing("Flag 2"));
    }).pipe(Effect.provide(serverWith(Stream.never)))
  );

  it.effect("does not take a sign of life for an empty list", () => {
    const { Changed } = LiveFlagsSchema.cases;

    return Effect.gen(function* () {
      yield* open;

      const afterSignOfLife = yield* WatchFlags.peek(project);

      assert.isTrue(AsyncResult.isInitial(afterSignOfLife));
    }).pipe(
      Effect.provide(
        browserWith(() =>
          Stream.concat(
            Stream.make(Changed.make({ deleted: [], flags: [] })),
            Stream.never
          )
        )
      )
    );
  });

  it.effect("connects again after the end of a stream", () =>
    Effect.gen(function* () {
      yield* open;

      const beforeReconnect = yield* shown;

      assert.deepStrictEqual(beforeReconnect, showing("Flag 1"));

      yield* pass("1 second");

      const afterReconnect = yield* shown;

      assert.deepStrictEqual(afterReconnect, showing("Flag 2"));
    }).pipe(Effect.provide(serverWith(Stream.empty)))
  );

  it.effect("connects again when the server ends a stream with an error", () =>
    Effect.gen(function* () {
      yield* open;

      const beforeReconnect = yield* shown;

      assert.deepStrictEqual(beforeReconnect, showing("Flag 1"));

      yield* pass("1 second");

      const afterReconnect = yield* shown;

      assert.deepStrictEqual(afterReconnect, showing("Flag 2"));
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

      assert.isTrue((yield* shown).isFailure);
    }).pipe(Effect.provide(browserWith(() => Stream.fail(lost))))
  );

  it.effect("tries again when the page already knows flags", () =>
    Effect.gen(function* () {
      const attempts = yield* Ref.make(0);

      const follow = yield* shareConnections(() =>
        Ref.updateAndGet(attempts, Num.increment).pipe(
          Effect.andThen(Effect.fail(lost)),
          Stream.fromEffect
        )
      );

      const events = yield* follow({
        ...project,
        part: "flags",
        version: "known",
      }).pipe(Stream.runDrain, Effect.forkScoped);

      yield* pass(0);

      yield* pass("1 second");

      const tried = yield* Ref.get(attempts);

      assert.strictEqual(tried, 2);

      assert.isUndefined(events.pollUnsafe());
    }).pipe(Effect.provide(TestQuery.layer()))
  );

  it.effect("has one connection for all parts, and says what it knows", () => {
    const { connected, requests, server } = recordingServer();

    return Effect.gen(function* () {
      yield* open;

      yield* watch(WatchSegments.changes(project));

      yield* setVisible(false);

      yield* pass(0);

      yield* setVisible(true);

      yield* pass(0);

      const flags = { part: "flags" as const, version: "first flags" };

      const asked = yield* Ref.get(requests);

      assert.deepStrictEqual(asked, [
        [{ part: "flags" }],
        [flags, { part: "segments" }],
        [flags, { part: "segments", version: "no segments" }],
      ]);

      const openConnections = yield* Ref.get(connected);

      assert.strictEqual(openConnections, 1);
    }).pipe(Effect.provide(browserWith(server)));
  });

  it.effect.each([
    { asked: { version: "1" }, versions: ["1", "1"] },
    { asked: {}, versions: ["1", "2"] },
    { asked: {}, versions: ["1", undefined] },
  ])(
    "asks once for a part that two follow with $versions",
    ({ asked, versions }) =>
      Effect.gen(function* () {
        const { requests, server } = recordingServer();
        const follow = yield* shareConnections(server);

        yield* Effect.forEach(
          versions,
          (version) => start(follow, { ...project, part: "flags", version }),
          { concurrency: 1, discard: true }
        );

        yield* pass(0);

        const all = yield* Ref.get(requests);

        assert.deepStrictEqual(all.at(-1), [{ ...asked, part: "flags" }]);
      }).pipe(Effect.provide(TestQuery.layer()))
  );

  it.effect("stays connected until nobody follows a part any more", () =>
    Effect.gen(function* () {
      const { connected, requests, server } = recordingServer();
      const follow = yield* shareConnections(server);

      const known = { ...project, version: "old" };
      const flags = yield* start(follow, { ...known, part: "flags" });
      const segments = yield* start(follow, { ...known, part: "segments" });

      yield* pass(0);

      const before = yield* Ref.get(requests);

      yield* Fiber.interrupt(flags);

      yield* pass("1 second");

      const askedAfterFlagsLeft = yield* Ref.get(requests);

      assert.deepStrictEqual(askedAfterFlagsLeft, before);

      const openForSegments = yield* Ref.get(connected);

      assert.strictEqual(openForSegments, 1);

      yield* Fiber.interrupt(segments);

      yield* pass("1 second");

      const openForNobody = yield* Ref.get(connected);

      assert.strictEqual(openForNobody, 0);
    }).pipe(Effect.provide(TestQuery.layer()))
  );

  it.effect("leaves one project and keeps the connection of the other", () =>
    Effect.gen(function* () {
      const { connected, requests, server } = recordingServer();
      const follow = yield* shareConnections(server);

      const flags = { part: "flags" as const, version: "old" };
      const left = yield* start(follow, { ...flags, projectId: kiosk.id });

      yield* pass(0);

      yield* start(follow, { ...flags, projectId: bakery.id });

      yield* pass(0);

      yield* Fiber.interrupt(left);

      yield* pass("1 second");

      const openForBakery = yield* Ref.get(connected);

      assert.strictEqual(openForBakery, 1);

      const asked = yield* Ref.get(requests);

      assert.lengthOf(asked, 2);
    }).pipe(Effect.provide(TestQuery.layer()))
  );
});
