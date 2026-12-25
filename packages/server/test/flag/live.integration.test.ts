import { assert, expect } from "@effect/vitest";
import { LiveFlagsSchema } from "@louver/contracts/flag/live";
import type { FlagOverviewSchema } from "@louver/contracts/flag/overview";
import { UserIdSchema } from "@louver/contracts/user/user";
import { ChangeSignal } from "@louver/db/change-signal";
import { Access } from "@louver/server/access";
import { Flags } from "@louver/server/flags";
import { LiveFlags } from "@louver/server/live-flags";
import { Members } from "@louver/server/members";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Equal from "effect/Equal";
import * as Fiber from "effect/Fiber";
import * as Fn from "effect/Function";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Queue from "effect/Queue";
import * as Ref from "effect/Ref";
import * as Stream from "effect/Stream";
import * as TestClock from "effect/testing/TestClock";
import { createTrace } from "vitest-spock";

import { onEachDatabase, onSqlite } from "../setup/databases.ts";
import {
  Services,
  checkout,
  createProject,
  createShop,
  editFlag,
  named,
} from "../setup/shop.ts";

type Overview = typeof FlagOverviewSchema.Type;

type Page = ReadonlyMap<Overview["id"], Overview>;

type Element = typeof LiveFlagsSchema.Type;

const signOfLife = LiveFlagsSchema.cases.Changed.make({
  deleted: [],
  flags: [],
});

const loseSignals = Layer.succeed(ChangeSignal, {
  announce: () => Effect.void,
  changes: () => Stream.make(undefined),
});

const putTogether = (known: Page, element: Element) => {
  const isSnapshot = LiveFlagsSchema.guards.Snapshot(element);
  const kept = isSnapshot ? [] : [...known];
  const deleted = isSnapshot ? [] : element.deleted;
  const sent = Arr.map(element.flags, (flag) => [flag.id, flag] as const);

  return new Map(
    Arr.filter([...kept, ...sent], ([id]) => !Arr.contains(deleted, id))
  );
};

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
  const { watch } = yield* LiveFlags;
  const { id: projectId } = yield* createProject;
  const page = yield* Ref.make<Page>(new Map());
  const isConnected = yield* Ref.make(false);

  const observe = Effect.gen(function* () {
    const known = yield* Ref.get(page);

    return {
      connected: yield* Ref.get(isConnected),
      known: revisionsOf([...known.values()]),
      rows: revisionsOf(yield* flags.list(projectId)),
    };
  });

  const trace = createTrace(yield* observe);

  const record = Effect.fnUntraced(function* (
    action: string,
    args: readonly string[],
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
    function* (groups: readonly (readonly ReturnType<typeof save>[])[]) {
      const elements = yield* watch(projectId).pipe(
        Stream.filter((element) => !Equal.equals(element, signOfLife)),
        Stream.toQueue({ capacity: "unbounded" })
      );

      yield* record("connect", [], Ref.set(isConnected, true));

      const receive = Effect.gen(function* () {
        const element = yield* Queue.take(elements);

        yield* Ref.update(page, (known) => putTogether(known, element));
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

  yield* whileConnected([
    [save("checkout"), save("search")],
    [save("checkout"), remove("search")],
  ]);

  yield* save("checkout");

  yield* whileConnected([]);

  yield* remove("checkout");

  yield* whileConnected([]);

  return trace;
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
      const trace = yield* watchFlags(Effect.void);

      yield* Effect.promise(() =>
        expect(trace).toConformTo("spec/live-flags.spock", likeTheModel)
      );
    })
  );
});

onSqlite(WithLive, (it) => {
  it.effect("the page follows the model even if every signal gets lost", () =>
    Effect.gen(function* () {
      const trace = yield* watchFlags(TestClock.adjust("30 seconds"));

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

        const watching = yield* watch(projectId).pipe(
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

  it.effect("somebody who loses the role hears nothing more", () =>
    Effect.gen(function* () {
      const { watch } = yield* LiveFlags;
      const members = yield* Members;
      const { flag, projectId } = yield* createShop;
      const userId = UserIdSchema.make("ann");
      const elements = yield* Queue.unbounded<Element>();

      yield* members.set({ role: "viewer", projectId, userId });

      const watching = yield* watch(projectId).pipe(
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

      assert.strictEqual(yield* Queue.size(elements), 0);
    }).pipe(Effect.provide(TestClock.layer()))
  );
});
