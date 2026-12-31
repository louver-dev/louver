import { assert, expect } from "@effect/vitest";
import {
  LiveFlagsSchema,
  applyLiveEvent,
  applySegmentsEvent,
} from "@louver/contracts/flag/live";
import type { FlagOverviewSchema } from "@louver/contracts/flag/overview";
import { UserIdSchema } from "@louver/contracts/user/user";
import { Access } from "@louver/server/access";
import { Flags } from "@louver/server/flags";
import { LiveFlags } from "@louver/server/live-flags";
import { Members } from "@louver/server/members";
import { Segments } from "@louver/server/segments";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Equal from "effect/Equal";
import * as Fiber from "effect/Fiber";
import * as Fn from "effect/Function";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Predicate from "effect/Predicate";
import * as Queue from "effect/Queue";
import * as Ref from "effect/Ref";
import * as Stream from "effect/Stream";
import * as TestClock from "effect/testing/TestClock";
import { createTrace } from "vitest-spock";

import { onEachDatabase, onSqlite } from "#test/setup/databases.ts";
import { loseSignals } from "#test/setup/lost-signals.ts";
import {
  Services,
  checkout,
  createProject,
  createShop,
  createTesters,
  editFlag,
  named,
  serving,
  servingSegment,
} from "#test/setup/shop.ts";

type Overview = typeof FlagOverviewSchema.Type;

type Element = Stream.Success<ReturnType<LiveFlags["Service"]["watch"]>>;

const isLiveEvent = (element: Element) =>
  !Predicate.isTagged(element, "Forgotten");

const signOfLife = LiveFlagsSchema.cases.SignOfLife.make({});

const revisionsOf = (flags: readonly Pick<Overview, "key" | "revision">[]) =>
  Arr.map(["checkout", "search"], (name) => [
    name,
    Fn.pipe(
      flags,
      Arr.findFirst(({ key }) => key === name),
      Option.match({ onNone: () => 0, onSome: ({ revision }) => revision })
    ),
  ]);

const watchFlags = Effect.fnUntraced(function* (
  untilTheServerReads: Effect.Effect<void>
) {
  const flags = yield* Flags;
  const { snapshot, watch } = yield* LiveFlags;
  const { id: projectId } = yield* createProject;

  const page = yield* Ref.make<{
    readonly flags: readonly Overview[];
    readonly version?: string | undefined;
  }>({ flags: [] });

  const firstTags = yield* Ref.make(Arr.empty<Element["_tag"]>());
  const isConnected = yield* Ref.make(false);

  const observe = Effect.gen(function* () {
    const connected = yield* Ref.get(isConnected);
    const { flags: shown } = yield* Ref.get(page);
    const stored = yield* flags.list(projectId);

    return {
      known: revisionsOf(shown),
      rows: revisionsOf(stored),
      connected,
    };
  });

  const atTheStart = yield* observe;
  const trace = createTrace(atTheStart);

  const record = Effect.fnUntraced(function* (
    action: string,
    args: readonly (boolean | string)[],
    run: Effect.Effect<unknown>
  ) {
    yield* run;

    const state = yield* observe;

    trace.step(action, [...args], state);

    return state;
  });

  const find = Effect.fnUntraced(function* (name: string) {
    const all = yield* flags.list(projectId);
    const flag = Arr.findFirst(all, ({ key }) => key === name);

    return Option.map(flag, ({ id }) => ({ flagId: id, projectId }));
  });

  const save = (name: string) =>
    record(
      "save",
      [name],
      Effect.gen(function* () {
        const ref = yield* find(name);

        yield* Option.isSome(ref)
          ? editFlag(ref.value, {})
          : flags.create({ ...checkout, ...named(name), projectId });
      }).pipe(Effect.provideService(Flags, flags), Effect.orDie)
    );

  const remove = (name: string) =>
    record(
      "delete",
      [name],
      find(name).pipe(
        Effect.flatMap(Effect.fromOption),
        Effect.flatMap((ref) => flags.delete(ref)),
        Effect.orDie
      )
    );

  const whileConnected = Effect.fnUntraced(
    function* (
      remembers: boolean,
      groups: readonly (readonly ReturnType<typeof save>[])[] = []
    ) {
      const { version = "" } = yield* Ref.get(page);

      const elements = yield* watch({
        parts: [remembers ? { part: "flags", version } : { part: "flags" }],
        projectId,
      }).pipe(
        Stream.filter(isLiveEvent),
        Stream.onFirst(({ _tag }) => Ref.update(firstTags, Arr.append(_tag))),
        Stream.filter((element) => !Equal.equals(element, signOfLife)),
        Stream.toQueue({ capacity: "unbounded" })
      );

      yield* record("connect", [remembers], Ref.set(isConnected, true));

      const receive = Effect.gen(function* () {
        const element = yield* Queue.take(elements);

        yield* Ref.update(page, ({ flags: known, version: before }) => ({
          flags: applyLiveEvent(known, element),
          version: "version" in element ? element.version : before,
        }));
      }).pipe(Effect.orDie);

      const receiveAll = untilTheServerReads.pipe(
        Effect.andThen(record("receive", [], receive)),
        Effect.repeat({ until: ({ known, rows }) => Equal.equals(known, rows) })
      );

      yield* receiveAll;

      for (const changes of groups) {
        yield* Effect.all(changes, { concurrency: 1 });

        yield* receiveAll;
      }
    },
    Effect.scoped,
    Effect.andThen(record("disconnect", [], Ref.set(isConnected, false)))
  );

  const load = Effect.gen(function* () {
    yield* record("connect", [false], Ref.set(isConnected, true));

    const loaded = yield* snapshot({ part: "flags", projectId });

    yield* record(
      "receive",
      [],
      Ref.set(page, {
        flags: applyLiveEvent([], loaded),
        version: loaded.version,
      })
    );

    yield* record("disconnect", [], Ref.set(isConnected, false));
  });

  yield* whileConnected(false, [
    [save("checkout"), save("search")],
    [save("checkout"), remove("search")],
  ]);

  yield* save("checkout");

  yield* whileConnected(true);

  yield* whileConnected(false);

  yield* load;

  yield* remove("checkout");

  yield* whileConnected(true);

  return { firstTags: yield* Ref.get(firstTags), trace };
});

const likeTheModel = {
  maxStutters: 0,
  model: "live",
  requireActions: ["connect", "delete", "disconnect", "receive", "save"],
  requireFields: ["connected", "known", "rows"],
};

const WithLive = LiveFlags.layer.pipe(Layer.provideMerge(Services));

onEachDatabase(WithLive, (it) => {
  it.effect("a page that puts all elements together follows the model", () =>
    Effect.gen(function* () {
      const { firstTags, trace } = yield* watchFlags(Effect.void);

      yield* Effect.promise(() =>
        expect(trace).toConformTo("spec/live-flags.spock", likeTheModel)
      );

      assert.deepStrictEqual(firstTags, [
        "Snapshot",
        "Changed",
        "Snapshot",
        "Changed",
      ]);
    })
  );
});

onSqlite(WithLive, (it) => {
  it.effect("the page follows the model even if every signal gets lost", () =>
    Effect.gen(function* () {
      const { trace } = yield* watchFlags(TestClock.adjust("30 seconds"));

      yield* Effect.promise(() =>
        expect(trace).toConformTo("spec/live-flags.spock", likeTheModel)
      );
    }).pipe(
      Effect.provide(LiveFlags.layer.pipe(Layer.provide(loseSignals)), {
        local: true,
      }),
      Effect.provide(TestClock.layer())
    )
  );

  it.effect(
    "gives a sign of life every 15 seconds and ends after 5 minutes",
    () =>
      Effect.gen(function* () {
        const { watch } = yield* LiveFlags;
        const { projectId } = yield* createShop;
        const elements = yield* Queue.unbounded<Element>();

        const watching = yield* watch({ projectId }).pipe(
          Stream.runForEach((element) => Queue.offer(elements, element)),
          Effect.forkScoped
        );

        const { _tag } = yield* Queue.take(elements);

        yield* TestClock.adjust("15 seconds");

        const quiet = yield* Queue.takeAll(elements);

        yield* TestClock.adjust("5 minutes");

        yield* Fiber.join(watching);

        assert.strictEqual(_tag, "Snapshot");

        assert.deepStrictEqual(quiet, [signOfLife]);
      }).pipe(Effect.provide(TestClock.layer()))
  );

  it.effect.each([{ part: "flags" }, { part: "project" }] as const)(
    "somebody who loses the role hears nothing more of $part",
    (part) =>
      Effect.gen(function* () {
        const { watch } = yield* LiveFlags;
        const members = yield* Members;
        const { flag, projectId } = yield* createShop;
        const userId = UserIdSchema.make("ann");
        const elements = yield* Queue.unbounded<Element>();

        yield* members.set({ role: "viewer", projectId, userId });

        const watching = yield* watch({ parts: [part], projectId }).pipe(
          Stream.runForEach((element) => Queue.offer(elements, element)),
          Effect.provideService(Access, { roles: members.rolesOf(userId) }),
          Effect.flip,
          Effect.forkScoped
        );

        yield* Queue.take(elements);

        yield* members.remove({ projectId, userId });

        yield* editFlag({ flagId: flag.id, projectId }, { tags: ["secret"] });

        yield* TestClock.adjust("15 seconds");

        const { _tag } = yield* Fiber.join(watching);

        assert.strictEqual(_tag, "ProjectNotFound");

        const unreadElements = yield* Queue.size(elements);

        assert.strictEqual(unreadElements, 0);
      }).pipe(Effect.provide(TestClock.layer()))
  );

  it.effect("sends the changes of segments and how many flags use them", () =>
    Effect.gen(function* () {
      const { watch } = yield* LiveFlags;
      const flags = yield* Flags;
      const segments = yield* Segments;
      const { inProduction, projectId, segment } = yield* createTesters;

      const elements = yield* watch({
        parts: [{ part: "segments" }],
        projectId,
      }).pipe(Stream.toQueue({ capacity: "unbounded" }));

      const save = (
        expectedRevision: number,
        config: Parameters<(typeof flags)["saveConfig"]>[0]["config"]
      ) => flags.saveConfig({ ...inProduction, config, expectedRevision });

      const next = Queue.take(elements);

      const events = yield* Effect.all(
        [
          next,
          Effect.andThen(save(0, servingSegment(segment.key)), next),
          Effect.andThen(save(1, serving("on")), next),
          Effect.andThen(
            segments.delete({ projectId, segmentId: segment.id }),
            next
          ),
        ],
        { concurrency: 1 }
      );

      assert.deepStrictEqual(
        Arr.map(
          Arr.scan(events, [], applySegmentsEvent),
          Arr.map(({ environments }) =>
            Arr.map(environments, ({ uses }) => uses)
          )
        ),
        [[], [[0, 0]], [[1, 0]], [[0, 0]], []]
      );
    })
  );
});
