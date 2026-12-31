import { assert } from "@effect/vitest";
import type { AuditRecordSchema } from "@louver/contracts/audit/event";
import type { AuditFilterSchema } from "@louver/contracts/audit/filter";
import { NameSchema } from "@louver/contracts/text";
import { Actor } from "@louver/server/actor";
import { databaseAudit, events } from "@louver/server/audit";
import { AuditLog } from "@louver/server/audit-log";
import { Projects } from "@louver/server/projects";
import { Segments } from "@louver/server/segments";
import * as Arr from "effect/Array";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Order from "effect/Order";

import { selectFrom, storeEntries } from "#test/setup/audit-entries.ts";
import { onEachDatabase } from "#test/setup/databases.ts";
import {
  Services,
  createProject,
  createShop,
  serveFirst,
  testers,
  withMembers,
} from "#test/setup/shop.ts";

type Page = Parameters<(typeof AuditLog.Service)["ofInstallation"]>[0];

type Entry = typeof AuditRecordSchema.Type;

const name = NameSchema.make("New");

onEachDatabase(Services.pipe(Layer.provide(databaseAudit)), (it) => {
  it.effect("shows the changes of one project, newest first and in pages", () =>
    Effect.gen(function* () {
      const log = yield* AuditLog;
      const projects = yield* Projects;
      const startedAt = yield* DateTime.nowAsDate;
      const { id: projectId, key } = yield* createProject;

      yield* projects
        .rename({ name, projectId })
        .pipe(
          Effect.repeat({ times: 49 }),
          Effect.provideService(Actor, "ann")
        );

      yield* createProject;

      const first = yield* log.ofProject({ projectId });
      const { id: before } = yield* Effect.fromOption(Arr.last(first));

      const second = yield* log.ofProject({
        before,
        projectId,
      });

      assert.deepStrictEqual(
        Arr.map(first, ({ actorId, event }) => ({ actorId, event })),
        Arr.makeBy(50, () => ({
          actorId: "ann",
          event: events["project.renamed"].make({ key, projectId }),
        }))
      );

      assert.deepStrictEqual(
        Arr.map(second, ({ actorId, event }) => ({ actorId, event })),
        [
          {
            actorId: null,
            event: events["project.created"].make({ key, projectId }),
          },
        ]
      );

      assert.isTrue(
        Arr.every(
          [...first, ...second],
          ({ createdAt }) => createdAt >= startedAt
        )
      );
    })
  );

  it.effect("shows the changes of all projects, also of deleted ones", () =>
    Effect.gen(function* () {
      const log = yield* AuditLog;
      const projects = yield* Projects;
      const kept = yield* createProject;
      const { id: projectId, key } = yield* createProject;

      yield* projects.delete(projectId);

      const all = yield* log.ofInstallation({});

      const lastEvents = [
        events["project.deleted"].make({ key, projectId }),
        events["project.created"].make({ key, projectId }),
        events["project.created"].make({
          key: kept.key,
          projectId: kept.id,
        }),
      ];

      assert.deepStrictEqual(
        Arr.map(Arr.take(all, 3), ({ event }) => event),
        lastEvents
      );

      const ofProject = yield* log.ofProject({ projectId });

      assert.deepStrictEqual(
        Arr.map(ofProject, ({ event }) => event),
        Arr.take(lastEvents, 2)
      );
    })
  );

  it.effect("shows nothing of an environment of another project", () =>
    Effect.gen(function* () {
      const { inProduction, projectId } = yield* createShop;
      const { id: otherId } = yield* createProject;
      const filter = { environmentIds: [inProduction.environmentId] };

      const own = yield* selectFrom(projectId, filter);
      const other = yield* selectFrom(otherId, filter);

      assert.deepStrictEqual(own, ["environment.created"]);

      assert.deepStrictEqual(other, []);
    })
  );

  it.effect("selects the changes that match every filter", () =>
    Effect.gen(function* () {
      const segments = yield* Segments;
      const { inProduction, inStaging, projectId } = yield* createShop;
      const { environmentId: production } = inProduction;
      const { environmentId: staging } = inStaging;

      const { id: segmentId } = yield* segments.create({
        ...testers,
        projectId,
      });

      const save = (ref: typeof inProduction) => serveFirst(ref, "beta");

      yield* save(inProduction).pipe(Effect.provideService(Actor, "ann"));

      yield* save(inStaging).pipe(Effect.provideService(Actor, "bob"));

      yield* segments
        .saveConfig({
          config: withMembers("ada"),
          environmentId: production,
          expectedRevision: 0,
          projectId,
          segmentId,
        })
        .pipe(Effect.provideService(Actor, "ann"));

      const select = (filter: typeof AuditFilterSchema.Type) =>
        selectFrom(projectId, filter);

      const selected = yield* Effect.all(
        {
          actor: select({ actorIds: ["bob"] }),
          actorAndEnvironment: select({
            actorIds: ["ann", "bob"],
            environmentIds: [staging],
            subjects: ["flag", "segment"],
          }),
          emptyLists: select({
            actorIds: [],
            environmentIds: [],
            subjects: [],
          }),
          environments: select({ environmentIds: [production, staging] }),
          flags: select({ subjects: ["flag"] }),
          nobody: select({ actorIds: ["bob"], subjects: ["segment"] }),
          segments: select({ subjects: ["segment"] }),
        },
        { concurrency: 1 }
      );

      const everything = [
        "segmentConfig.saved",
        "flagConfig.saved",
        "flagConfig.saved",
        "segment.created",
        "flag.created",
        "environment.created",
        "environment.created",
        "project.created",
      ];

      assert.deepStrictEqual<unknown>(selected, {
        actor: ["flagConfig.saved"],
        actorAndEnvironment: ["flagConfig.saved"],
        emptyLists: everything,
        environments: [
          "segmentConfig.saved",
          "flagConfig.saved",
          "flagConfig.saved",
          "environment.created",
          "environment.created",
        ],
        flags: ["flagConfig.saved", "flagConfig.saved", "flag.created"],
        nobody: [],
        segments: ["segmentConfig.saved", "segment.created"],
      });
    })
  );

  it.effect.each([
    { actors: ["ann"], name: "one actor", sizes: [50, 10, 0] },
    { actors: ["ann", "bob", "ann"], name: "two actors", sizes: [50, 50, 20] },
  ])("pages of $name have every match once, in order", ({ actors, sizes }) =>
    Effect.gen(function* () {
      const log = yield* AuditLog;
      const { id: projectId } = yield* createProject;
      const inProject = (actor: string) => `${actor} of ${projectId}`;
      const actorIds = Arr.map(actors, (actor) => inProject(actor));

      yield* storeEntries(
        projectId,
        Arr.flatten(Arr.makeBy(60, () => [inProject("ann"), inProject("bob")]))
      );

      const readPages = Effect.fnUntraced(function* <E>(
        read: (page: Page) => Effect.Effect<readonly Entry[], E>
      ) {
        const first = yield* read({ actorIds });
        const { id: lastOfFirst } = yield* Effect.fromOption(Arr.last(first));
        const second = yield* read({ actorIds, before: lastOfFirst });
        const { id: lastOfSecond } = yield* Effect.fromOption(Arr.last(second));
        const third = yield* read({ actorIds, before: lastOfSecond });

        return [first, second, third];
      });

      const pages = yield* readPages((page) =>
        log.ofProject({ ...page, projectId })
      );

      const everywhere = yield* readPages(log.ofInstallation);
      const matches = Arr.flatten(pages);
      const ids = Arr.map(matches, ({ id }) => id);

      assert.deepStrictEqual(
        Arr.map(pages, ({ length }) => length),
        sizes
      );

      assert.deepStrictEqual(ids, Arr.sort(ids, Order.flip(Order.String)));

      assert.strictEqual(new Set(ids).size, ids.length);

      assert.isTrue(
        Arr.every(matches, ({ actorId }) => Arr.contains(actorIds, actorId))
      );

      assert.deepStrictEqual(everywhere, pages);
    })
  );
});
