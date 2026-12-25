import { assert } from "@effect/vitest";
import { NameSchema } from "@louver/contracts/text";
import { Actor } from "@louver/server/actor";
import { databaseAudit, events } from "@louver/server/audit";
import { AuditLog } from "@louver/server/audit-log";
import { Projects } from "@louver/server/projects";
import * as Arr from "effect/Array";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import { onEachDatabase } from "../setup/databases.ts";
import { Services, createProject } from "../setup/shop.ts";

const name = NameSchema.make("New");

onEachDatabase(Services.pipe(Layer.provide(databaseAudit)), (it) => {
  it.effect("shows the changes of one project, newest first and in pages", () =>
    Effect.gen(function* () {
      const log = yield* AuditLog;
      const projects = yield* Projects;
      const startedAt = yield* DateTime.nowAsDate;
      const { id: projectId } = yield* createProject;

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
          event: events["project.renamed"].make({ projectId }),
        }))
      );

      assert.deepStrictEqual(
        Arr.map(second, ({ actorId, event }) => ({ actorId, event })),
        [
          {
            actorId: null,
            event: events["project.created"].make({ projectId }),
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
      const { id: kept } = yield* createProject;
      const { id: deleted } = yield* createProject;

      yield* projects.delete(deleted);

      const all = yield* log.ofInstallation({});

      const lastEvents = [
        events["project.deleted"].make({ projectId: deleted }),
        events["project.created"].make({ projectId: deleted }),
        events["project.created"].make({ projectId: kept }),
      ];

      assert.deepStrictEqual(
        Arr.map(Arr.take(all, 3), ({ event }) => event),
        lastEvents
      );

      assert.deepStrictEqual(
        Arr.map(
          yield* log.ofProject({ projectId: deleted }),
          ({ event }) => event
        ),
        Arr.take(lastEvents, 2)
      );
    })
  );
});
