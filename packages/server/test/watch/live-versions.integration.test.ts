import { assert } from "@effect/vitest";
import { ProjectNewsSchema } from "@louver/contracts/project/live";
import { Unauthorized } from "@louver/contracts/user/unauthorized";
import { UserIdSchema } from "@louver/contracts/user/user";
import { Database } from "@louver/db/database";
import { Access } from "@louver/server/access";
import { CallerSession, LiveVersions } from "@louver/server/live-versions";
import { Members } from "@louver/server/members";
import { Segments } from "@louver/server/segments";
import { eq } from "drizzle-orm";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Layer from "effect/Layer";
import * as Queue from "effect/Queue";
import * as Ref from "effect/Ref";
import * as Stream from "effect/Stream";
import * as TestClock from "effect/testing/TestClock";

import { onEachDatabase, onSqlite } from "#test/setup/databases.ts";
import { loseSignals } from "#test/setup/lost-signals.ts";
import { Services, createShop, editFlag, testers } from "#test/setup/shop.ts";

const { ProjectChanged, SignOfLife } = ProjectNewsSchema.cases;

const withLostSignals = Effect.provide(
  LiveVersions.layer.pipe(Layer.provide(loseSignals)),
  { local: true }
);

const WithVersions = LiveVersions.layer.pipe(Layer.provideMerge(Services));

onEachDatabase(WithVersions, (it) => {
  it.effect("sends the version at the start and after each change", () =>
    Effect.gen(function* () {
      const { follow } = yield* LiveVersions;
      const db = yield* Database;
      const { projects } = db.tables;
      const segments = yield* Segments;
      const { flag, projectId } = yield* createShop;

      const news = yield* follow({ projectId }).pipe(
        Stream.toQueue({ capacity: "unbounded" })
      );

      const saved = db
        .select({ version: projects.versionId })
        .from(projects)
        .where(eq(projects.id, projectId))
        .pipe(
          Effect.map(([project]) =>
            ProjectChanged.make({ version: project?.version ?? "" })
          )
        );

      const atStart = yield* Queue.take(news);

      const savedAtStart = yield* saved;

      assert.deepStrictEqual(atStart, savedAtStart);

      yield* segments.create({ ...testers, projectId });

      const afterSegment = yield* Queue.take(news);

      const savedAfterSegment = yield* saved;

      assert.deepStrictEqual(afterSegment, savedAfterSegment);

      yield* editFlag({ flagId: flag.id, projectId }, { tags: ["new"] });

      const afterFlag = yield* Queue.take(news);

      const savedAfterFlag = yield* saved;

      assert.deepStrictEqual(afterFlag, savedAfterFlag);
    }).pipe(Effect.scoped)
  );
});

onSqlite(WithVersions, (it) => {
  it.effect(
    "gives a sign of life every 15 seconds and ends after 5 minutes",
    () =>
      Effect.gen(function* () {
        const { follow } = yield* LiveVersions;
        const { projectId } = yield* createShop;
        const news = yield* Queue.unbounded<typeof ProjectNewsSchema.Type>();

        const following = yield* follow({ projectId }).pipe(
          Stream.runForEach((element) => Queue.offer(news, element)),
          Effect.forkScoped
        );

        const { _tag } = yield* Queue.take(news);

        yield* TestClock.adjust("15 seconds");

        const quiet = yield* Queue.takeAll(news);

        yield* TestClock.adjust("5 minutes");

        yield* Fiber.join(following);

        assert.strictEqual(_tag, "ProjectChanged");

        assert.deepStrictEqual(quiet, [SignOfLife.make({})]);
      }).pipe(Effect.provide(TestClock.layer()))
  );

  it.effect("no sign of life after the session is over", () =>
    Effect.gen(function* () {
      const { follow } = yield* LiveVersions;
      const { projectId } = yield* createShop;
      const news = yield* Queue.unbounded<typeof ProjectNewsSchema.Type>();
      const isOver = yield* Ref.make(false);

      const session = Ref.get(isOver).pipe(
        Effect.flatMap((over) => (over ? new Unauthorized() : Effect.void))
      );

      const following = yield* follow({ projectId }).pipe(
        Stream.runForEach((element) => Queue.offer(news, element)),
        Effect.provideService(CallerSession, session),
        Effect.flip,
        Effect.forkScoped
      );

      yield* Queue.take(news);

      yield* Ref.set(isOver, true);

      yield* TestClock.adjust("15 seconds");

      const unread = yield* Queue.size(news);

      assert.strictEqual(unread, 0);

      const { _tag } = yield* Fiber.join(following);

      assert.strictEqual(_tag, "Unauthorized");
    }).pipe(Effect.provide(TestClock.layer()))
  );

  it.effect("sends a change also when nothing tells about it", () =>
    Effect.gen(function* () {
      const { follow } = yield* LiveVersions;
      const segments = yield* Segments;
      const { projectId } = yield* createShop;

      const versions = yield* follow({ projectId }).pipe(
        Stream.filter(ProjectNewsSchema.guards.ProjectChanged),
        Stream.toQueue({ capacity: "unbounded" })
      );

      const atStart = yield* Queue.take(versions);

      yield* segments.create({ ...testers, projectId });

      yield* TestClock.adjust("30 seconds");

      const later = yield* Queue.take(versions);

      assert.notStrictEqual(later.version, atStart.version);
    }).pipe(Effect.scoped, withLostSignals, Effect.provide(TestClock.layer()))
  );

  it.effect("somebody who loses the role hears nothing more", () =>
    Effect.gen(function* () {
      const { follow } = yield* LiveVersions;
      const members = yield* Members;
      const segments = yield* Segments;
      const { projectId } = yield* createShop;
      const userId = UserIdSchema.make("ann");
      const news = yield* Queue.unbounded<typeof ProjectNewsSchema.Type>();

      yield* members.set({ role: "viewer", projectId, userId });

      const following = yield* follow({ projectId }).pipe(
        Stream.runForEach((element) => Queue.offer(news, element)),
        Effect.provideService(Access, { roles: members.rolesOf(userId) }),
        Effect.flip,
        Effect.forkScoped
      );

      yield* Queue.take(news);

      yield* members.remove({ projectId, userId });

      yield* segments.create({ ...testers, projectId });

      yield* TestClock.adjust("15 seconds");

      const { _tag } = yield* Fiber.join(following);

      assert.strictEqual(_tag, "ProjectNotFound");

      const unread = yield* Queue.size(news);

      assert.strictEqual(unread, 0);
    }).pipe(Effect.provide(TestClock.layer()))
  );
});
