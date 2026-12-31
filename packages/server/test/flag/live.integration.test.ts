import { assert, expect } from "@effect/vitest";
import {
  LiveFlagsSchema,
  applySegmentsEvent,
} from "@louver/contracts/flag/live";
import type { ListedSegmentSchema } from "@louver/contracts/segment/listed";
import { UserIdSchema } from "@louver/contracts/user/user";
import { Access } from "@louver/server/access";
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
import * as Struct from "effect/Struct";
import * as TestClock from "effect/testing/TestClock";
import { createTrace } from "vitest-spock";

import { onEachDatabase, onSqlite } from "#test/setup/databases.ts";
import { loseSignals } from "#test/setup/lost-signals.ts";
import {
  Services,
  createProject,
  createShop,
  named,
  testers,
} from "#test/setup/shop.ts";

type Listed = typeof ListedSegmentSchema.Type;

type Element = Stream.Success<ReturnType<LiveFlags["Service"]["watch"]>>;

const isLiveEvent = (element: Element) =>
  !Predicate.isTagged(element, "Forgotten");

const signOfLife = LiveFlagsSchema.cases.SignOfLife.make({});

const revisionsOf = (all: readonly Pick<Listed, "key" | "revision">[]) =>
  Arr.map(["testers", "partners"], (name) => [
    name,
    Fn.pipe(
      all,
      Arr.findFirst(({ key }) => key === name),
      Option.match({ onNone: () => 0, onSome: ({ revision }) => revision })
    ),
  ]);

const watchSegments = Effect.fnUntraced(function* (
  untilTheServerReads: Effect.Effect<void>
) {
  const segments = yield* Segments;
  const { snapshot, watch } = yield* LiveFlags;
  const { id: projectId } = yield* createProject;

  const page = yield* Ref.make<{
    readonly segments: readonly Listed[];
    readonly version?: string | undefined;
  }>({ segments: [] });

  const firstTags = yield* Ref.make(Arr.empty<Element["_tag"]>());
  const isConnected = yield* Ref.make(false);

  const observe = Effect.gen(function* () {
    const connected = yield* Ref.get(isConnected);
    const { segments: shown } = yield* Ref.get(page);
    const stored = yield* segments.list(projectId);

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
    const all = yield* segments.list(projectId);

    return Arr.findFirst(all, ({ key }) => key === name);
  });

  const save = (name: string) =>
    record(
      "save",
      [name],
      Effect.gen(function* () {
        const known = yield* find(name);

        yield* Option.isSome(known)
          ? segments.update({
              ...Struct.pick(known.value, ["description", "name"]),
              expectedRevision: known.value.revision,
              projectId,
              segmentId: known.value.id,
            })
          : segments.create({ ...testers, ...named(name), projectId });
      }).pipe(Effect.orDie)
    );

  const remove = (name: string) =>
    record(
      "delete",
      [name],
      find(name).pipe(
        Effect.flatMap(Effect.fromOption),
        Effect.flatMap(({ id }) =>
          segments.delete({ projectId, segmentId: id })
        ),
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
        parts: [
          remembers ? { part: "segments", version } : { part: "segments" },
        ],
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

        yield* Ref.update(page, ({ segments: known, version: before }) => ({
          segments: applySegmentsEvent(known, element),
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

    const loaded = yield* snapshot({ part: "segments", projectId });

    yield* record(
      "receive",
      [],
      Ref.set(page, {
        segments: applySegmentsEvent([], loaded),
        version: loaded.version,
      })
    );

    yield* record("disconnect", [], Ref.set(isConnected, false));
  });

  yield* whileConnected(false, [
    [save("testers"), save("partners")],
    [save("testers"), remove("partners")],
  ]);

  yield* save("testers");

  yield* whileConnected(true);

  yield* whileConnected(false);

  yield* load;

  yield* remove("testers");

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
      const { firstTags, trace } = yield* watchSegments(Effect.void);

      yield* Effect.promise(() =>
        expect(trace).toConformTo("spec/live-segments.spock", likeTheModel)
      );

      assert.deepStrictEqual(firstTags, [
        "SegmentsSnapshot",
        "SegmentsChanged",
        "SegmentsSnapshot",
        "SegmentsChanged",
      ]);
    })
  );
});

onSqlite(WithLive, (it) => {
  it.effect("the page follows the model even if every signal gets lost", () =>
    Effect.gen(function* () {
      const { trace } = yield* watchSegments(TestClock.adjust("30 seconds"));

      yield* Effect.promise(() =>
        expect(trace).toConformTo("spec/live-segments.spock", likeTheModel)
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

        const watching = yield* watch({
          parts: [{ part: "project" }],
          projectId,
        }).pipe(
          Stream.runForEach((element) => Queue.offer(elements, element)),
          Effect.forkScoped
        );

        const { _tag } = yield* Queue.take(elements);

        yield* TestClock.adjust("15 seconds");

        const quiet = yield* Queue.takeAll(elements);

        yield* TestClock.adjust("5 minutes");

        yield* Fiber.join(watching);

        assert.strictEqual(_tag, "ProjectChanged");

        assert.deepStrictEqual(quiet, [signOfLife]);
      }).pipe(Effect.provide(TestClock.layer()))
  );

  it.effect.each([{ part: "segments" }, { part: "project" }] as const)(
    "somebody who loses the role hears nothing more of $part",
    (part) =>
      Effect.gen(function* () {
        const { watch } = yield* LiveFlags;
        const members = yield* Members;
        const segments = yield* Segments;
        const { projectId } = yield* createShop;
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

        yield* segments.create({ ...testers, projectId });

        yield* TestClock.adjust("15 seconds");

        const { _tag } = yield* Fiber.join(watching);

        assert.strictEqual(_tag, "ProjectNotFound");

        const unreadElements = yield* Queue.size(elements);

        assert.strictEqual(unreadElements, 0);
      }).pipe(Effect.provide(TestClock.layer()))
  );
});
