import { assert } from "@effect/vitest";
import type { AuditFilterSchema } from "@louver/contracts/audit-filter";
import { NameSchema } from "@louver/contracts/text";
import { Actor } from "@louver/server/actor";
import { databaseAudit, events } from "@louver/server/audit";
import { AuditLog } from "@louver/server/audit-log";
import { Flags } from "@louver/server/flags";
import { Projects } from "@louver/server/projects";
import { Segments } from "@louver/server/segments";
import * as Arr from "effect/Array";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Order from "effect/Order";

import { storeEntries } from "../setup/audit-entries.ts";
import { onEachDatabase } from "../setup/databases.ts";
import {
  Services,
  createProject,
  createShop,
  serving,
  testers,
  withMembers,
} from "../setup/shop.ts";

const name = NameSchema.make("New");

const storeEntriesOfTwoActors = Effect.gen(function* () {
  const { id: projectId } = yield* createProject;
  const actor = `actor of ${projectId}`;

  yield* storeEntries(
    projectId,
    Arr.flatten(Arr.makeBy(60, () => [actor, "ann"]))
  );

  return { actor, projectId };
});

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

  it.effect("selects the changes that match every filter", () =>
    Effect.gen(function* () {
      const log = yield* AuditLog;
      const flags = yield* Flags;
      const segments = yield* Segments;
      const { inProduction, inStaging, projectId } = yield* createShop;
      const { environmentId: production } = inProduction;
      const { environmentId: staging } = inStaging;

      const { id: segmentId } = yield* segments.create({
        ...testers,
        projectId,
      });

      const save = (ref: typeof inProduction) =>
        flags.saveConfig({
          ...ref,
          config: serving("beta"),
          expectedRevision: 0,
        });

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
        log
          .ofProject({ ...filter, projectId })
          .pipe(Effect.map(Arr.map(({ event }) => event._tag)));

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

  it.effect("pages of one actor have every match once", () =>
    Effect.gen(function* () {
      const log = yield* AuditLog;
      const { actor, projectId } = yield* storeEntriesOfTwoActors;

      const inProject = { actorIds: [actor], projectId };
      const everywhere = { actorIds: [actor] };
      const first = yield* log.ofProject(inProject);
      const { id: before } = yield* Effect.fromOption(Arr.last(first));
      const second = yield* log.ofProject({ ...inProject, before });
      const matches = [...first, ...second];

      assert.deepStrictEqual([first.length, second.length], [50, 10]);

      assert.strictEqual(new Set(Arr.map(matches, ({ id }) => id)).size, 60);

      assert.isTrue(Arr.every(matches, ({ actorId }) => actorId === actor));

      const firstEverywhere = yield* log.ofInstallation(everywhere);

      assert.deepStrictEqual(firstEverywhere, first);

      const secondEverywhere = yield* log.ofInstallation({
        ...everywhere,
        before,
      });

      assert.deepStrictEqual(secondEverywhere, second);
    })
  );

  it.effect("pages of several actors have every match once, in order", () =>
    Effect.gen(function* () {
      const log = yield* AuditLog;
      const { actor, projectId } = yield* storeEntriesOfTwoActors;
      const byBoth = { actorIds: [actor, "ann", actor], projectId };
      const latest = yield* log.ofProject(byBoth);
      const { id: last } = yield* Effect.fromOption(Arr.last(latest));
      const older = yield* log.ofProject({ ...byBoth, before: last });
      const { id: oldest } = yield* Effect.fromOption(Arr.last(older));
      const rest = yield* log.ofProject({ ...byBoth, before: oldest });
      const ids = Arr.map([...latest, ...older, ...rest], ({ id }) => id);

      assert.deepStrictEqual(
        [latest.length, older.length, rest.length],
        [50, 50, 20]
      );

      assert.deepStrictEqual(ids, Arr.sort(ids, Order.flip(Order.String)));

      assert.strictEqual(new Set(ids).size, 120);
    })
  );
});
