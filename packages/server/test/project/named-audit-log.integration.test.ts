import { assert } from "@effect/vitest";
import { SegmentIdSchema } from "@louver/contracts/segment/id";
import { NameSchema } from "@louver/contracts/text";
import { Audit, databaseAudit, events } from "@louver/server/audit";
import { AuditLog } from "@louver/server/audit-log";
import { Environments } from "@louver/server/environments";
import { Flags } from "@louver/server/flags";
import { Projects } from "@louver/server/projects";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import { NamedAuditLog } from "#server/project/named-audit-log.ts";
import { onSqlite } from "#test/setup/databases.ts";
import {
  Services,
  createProject,
  createTesters,
  editFlag,
  named,
  serveFirst,
} from "#test/setup/shop.ts";

const WithNames = NamedAuditLog.layer.pipe(
  Layer.provideMerge(Services),
  Layer.provideMerge(databaseAudit)
);

onSqlite(WithNames, (it) => {
  it.effect("each entry has the names of today, and none of what is gone", () =>
    Effect.gen(function* () {
      const environments = yield* Environments;
      const flags = yield* Flags;
      const log = yield* AuditLog;
      const { ofInstallation, ofProject } = yield* NamedAuditLog;

      const { flag, inProduction, inStaging, projectId, projectKey } =
        yield* createTesters;

      yield* serveFirst(inProduction, "on");

      yield* serveFirst(inStaging, "on");

      const { flagId } = inProduction;
      const name = NameSchema.make("New");

      yield* editFlag({ flagId, projectId }, { name });

      yield* environments.delete({
        environmentId: inStaging.environmentId,
        projectId,
      });

      const production = named("production");
      const renamed = { key: flag.key, name };
      const project = named(projectKey);

      const page = yield* ofProject({ projectId });

      assert.deepStrictEqual(
        Arr.map(page, ({ event, names }) => [event._tag, names] as const),
        [
          ["environment.deleted", { project }],
          ["flag.updated", { flag: renamed, project }],
          ["flagConfig.saved", { flag: renamed, project }],
          [
            "flagConfig.saved",
            { environment: production, flag: renamed, project },
          ],
          ["segment.created", { project, segment: named("testers") }],
          ["flag.created", { flag: renamed, project }],
          ["environment.created", { project }],
          ["environment.created", { environment: production, project }],
          ["project.created", { project }],
        ]
      );

      yield* flags.delete({ flagId, projectId });

      const everywhere = yield* ofInstallation({ subjects: ["flag"] });

      assert.isTrue(Arr.every(everywhere, ({ names }) => !("flag" in names)));

      const plain = yield* log.ofInstallation({ subjects: ["flag"] });

      assert.deepStrictEqual(
        Arr.map(everywhere, ({ names: _, ...entry }) => entry),
        plain
      );
    })
  );

  it.effect("an entry never has the name of something else", () =>
    Effect.gen(function* () {
      const { record } = yield* Audit;
      const { ofInstallation, ofProject } = yield* NamedAuditLog;
      const { inProduction, projectId, projectKey } = yield* createTesters;
      const other = yield* createTesters;
      const { flagId } = inProduction;
      const project = named(projectKey);

      yield* Effect.forEach(
        [
          events["flagConfig.saved"].make({
            ...other.inProduction,
            projectId,
            revision: 1,
          }),
          events["segment.updated"].make({
            projectId,
            segmentId: other.segment.id,
          }),
          events["segment.updated"].make({
            projectId,
            segmentId: SegmentIdSchema.make(flagId),
          }),
          events["flag.updated"].make({ flagId, projectId }),
        ],
        record,
        { concurrency: 1 }
      );

      const ofEach = yield* Effect.all(
        [ofProject({ projectId }), ofInstallation({})],
        { concurrency: 1 }
      );

      assert.deepStrictEqual<unknown>(
        Arr.map(ofEach, (page) =>
          Arr.map(Arr.take(page, 4), ({ names }) => names)
        ),
        Arr.replicate(
          [
            { flag: named("checkout"), project },
            { project },
            { project },
            { project },
          ],
          2
        )
      );

      const ofBoth = yield* ofInstallation({ subjects: ["project"] });

      assert.deepStrictEqual(
        Arr.map(Arr.take(ofBoth, 2), ({ names }) => names),
        [{ project: named(other.projectKey) }, { project }]
      );
    })
  );

  it.effect("a new project gives its name only to its own entries", () =>
    Effect.gen(function* () {
      const projects = yield* Projects;
      const { ofInstallation } = yield* NamedAuditLog;
      const gone = yield* createProject;
      const { key } = gone;

      yield* projects.delete(gone.id);

      const { name } = yield* projects.create({
        key,
        name: NameSchema.make("New"),
      });

      const newest = yield* ofInstallation({ subjects: ["project"] });

      assert.deepStrictEqual(
        Arr.map(
          Arr.take(newest, 3),
          ({ event, names }) => [event._tag, names] as const
        ),
        [
          ["project.created", { project: { key, name } }],
          ["project.deleted", {}],
          ["project.created", {}],
        ]
      );
    })
  );
});
