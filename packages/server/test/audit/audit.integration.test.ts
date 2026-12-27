import { assert } from "@effect/vitest";
import { UserIdSchema } from "@louver/contracts/user/user";
import { Database } from "@louver/db/database";
import { Actor } from "@louver/server/actor";
import { Audit, databaseAudit } from "@louver/server/audit";
import { Environments } from "@louver/server/environments";
import { Flags } from "@louver/server/flags";
import { Members } from "@louver/server/members";
import { Projects } from "@louver/server/projects";
import { SdkKeys } from "@louver/server/sdk-keys";
import { Segments } from "@louver/server/segments";
import { eq } from "drizzle-orm";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import { onEachDatabase } from "../setup/databases.ts";
import {
  Services,
  checkout,
  createProject,
  createShop,
  editFlag,
  isDefect,
  named,
  outcomeOf,
  serving,
  testers,
  withMembers,
} from "../setup/shop.ts";

const { name } = named("new");
const userId = UserIdSchema.make("bob");

onEachDatabase(Services.pipe(Layer.provide(databaseAudit)), (it) => {
  it.effect("every change leaves one event with its ids and its actor", () =>
    Effect.gen(function* () {
      const { select, tables } = yield* Database;
      const environments = yield* Environments;
      const flags = yield* Flags;
      const members = yield* Members;
      const projects = yield* Projects;
      const sdkKeys = yield* SdkKeys;
      const segments = yield* Segments;

      const { inProduction, inStaging, projectId, projectKey } =
        yield* createShop;

      const { environmentId, flagId } = inProduction;
      const staging = { environmentId: inStaging.environmentId, projectId };
      const flag = { flagId, projectId };
      const member = { projectId, userId };

      const { key } = yield* sdkKeys.create({
        ...staging,
        kind: "server",
        name,
      });

      const { id: segmentId } = yield* segments.create({
        ...testers,
        projectId,
      });

      const segment = { projectId, segmentId };
      const sdkKey = { ...staging, sdkKeyId: key.id };

      const save = flags.saveConfig({
        ...inProduction,
        config: serving("beta"),
        expectedRevision: 0,
      });

      yield* Effect.all(
        [
          projects.rename({ name, projectId }),
          environments.rename({ ...staging, name }),
          environments.setAdminsOnly({ ...staging, adminsOnly: true }),
          members.set({ ...member, role: "editor" }),
          members.remove(member),
          sdkKeys.delete(sdkKey),
          environments.delete(staging),
          save,
          outcomeOf(save),
          editFlag(flag, { name }),
          flags.delete(flag),
          segments.update({ ...segment, ...testers, expectedRevision: 1 }),
          segments.saveConfig({
            ...segment,
            config: withMembers("ada"),
            environmentId,
            expectedRevision: 0,
          }),
          segments.delete(segment),
          projects.delete(projectId),
        ],
        { concurrency: 1, discard: true }
      ).pipe(Effect.provideService(Actor, "ann"));

      const rows = yield* select({
        actorId: tables.auditEvents.actorId,
        environmentId: tables.auditEvents.environmentId,
        event: tables.auditEvents.event,
      })
        .from(tables.auditEvents)
        .where(eq(tables.auditEvents.projectId, projectId))
        .orderBy(tables.auditEvents.id);

      const { kind, lastCharacters } = key;

      const about = {
        flag: { ...flag, key: "checkout" },
        production: { key: "production", environmentId, projectId },
        project: { key: projectKey, projectId },
        sdkKey: {
          ...sdkKey,
          environmentKey: "staging",
          kind,
          lastCharacters,
        },
        segment: { ...segment, key: "testers" },
        staging: { ...staging, key: "staging" },
      };

      assert.deepStrictEqual(
        Arr.map(rows, ({ actorId, environmentId: column, event }) => {
          const { _tag, ...details } = event;

          return [_tag, actorId, column, details];
        }),
        [
          ["project.created", null, null, about.project],
          ["environment.created", null, environmentId, about.production],
          ["environment.created", null, staging.environmentId, about.staging],
          ["flag.created", null, null, about.flag],
          ["sdkKey.created", null, staging.environmentId, about.sdkKey],
          ["segment.created", null, null, about.segment],
          ["project.renamed", "ann", null, about.project],
          ["environment.renamed", "ann", staging.environmentId, about.staging],
          [
            "environment.adminsOnlySet",
            "ann",
            staging.environmentId,
            { ...about.staging, adminsOnly: true },
          ],
          ["member.set", "ann", null, { ...member, role: "editor" }],
          ["member.removed", "ann", null, member],
          ["sdkKey.deleted", "ann", staging.environmentId, about.sdkKey],
          ["environment.deleted", "ann", staging.environmentId, about.staging],
          [
            "flagConfig.saved",
            "ann",
            environmentId,
            {
              ...about.flag,
              environmentKey: "production",
              environmentId,
              revision: 1,
            },
          ],
          ["flag.updated", "ann", null, about.flag],
          ["flag.deleted", "ann", null, about.flag],
          ["segment.updated", "ann", null, about.segment],
          [
            "segmentConfig.saved",
            "ann",
            environmentId,
            {
              ...about.segment,
              environmentKey: "production",
              environmentId,
              revision: 1,
            },
          ],
          ["segment.deleted", "ann", null, about.segment],
          ["project.deleted", "ann", null, about.project],
        ]
      );
    })
  );
});

const brokenAudit = Layer.succeed(Audit, {
  record: () => Effect.die("no space left"),
});

onEachDatabase(Services, (it) => {
  it.effect("a change without its event is undone", () =>
    Effect.gen(function* () {
      const environments = yield* Environments;
      const flags = yield* Flags;
      const members = yield* Members;
      const projects = yield* Projects;
      const { inProduction, projectId } = yield* createShop;

      const { environmentId, flagId } = inProduction;
      const environment = { environmentId, projectId };
      const sdkKeys = yield* SdkKeys;
      const segments = yield* Segments;

      const { key } = yield* sdkKeys.create({
        ...environment,
        kind: "server",
        name,
      });

      const flag = { flagId, projectId };

      const { id: segmentId } = yield* segments.create({
        ...testers,
        projectId,
      });

      const segment = { projectId, segmentId };

      const everything = Effect.all(
        {
          config: flags.getConfig(inProduction),
          environments: environments.list(projectId),
          flags: flags.list(projectId),
          history: flags.history(inProduction),
          members: members.list(projectId),
          projects: projects.list,
          sdkKeys: sdkKeys.list(environment),
          segment: segments.getConfig({ ...environment, segmentId }),
          segments: segments.list(projectId),
        },
        { concurrency: 1 }
      );

      yield* members.set({ role: "editor", projectId, userId });

      const before = yield* everything;

      const writes = Effect.gen(function* () {
        const broken = {
          environments: yield* Environments,
          flags: yield* Flags,
          members: yield* Members,
          projects: yield* Projects,
          sdkKeys: yield* SdkKeys,
          segments: yield* Segments,
        };

        return yield* Effect.all(
          [
            isDefect(createProject),
            isDefect(broken.projects.rename({ name, projectId })),
            isDefect(broken.projects.delete(projectId)),
            isDefect(
              broken.environments.create({ ...named("new"), projectId })
            ),
            isDefect(broken.environments.rename({ ...environment, name })),
            isDefect(broken.environments.delete(environment)),
            isDefect(
              broken.environments.setAdminsOnly({
                ...environment,
                adminsOnly: true,
              })
            ),
            isDefect(broken.members.set({ role: "admin", projectId, userId })),
            isDefect(broken.members.remove({ projectId, userId })),
            isDefect(
              broken.flags.create({ ...checkout, ...named("new"), projectId })
            ),
            isDefect(
              broken.sdkKeys.create({ ...environment, kind: "client", name })
            ),
            isDefect(
              broken.sdkKeys.delete({ ...environment, sdkKeyId: key.id })
            ),
            isDefect(editFlag(flag, { name })),
            isDefect(broken.flags.delete(flag)),
            isDefect(
              broken.flags.saveConfig({
                ...inProduction,
                config: serving("beta"),
                expectedRevision: 0,
              })
            ),
            isDefect(
              broken.segments.create({
                ...testers,
                ...named("new"),
                projectId,
              })
            ),
            isDefect(
              broken.segments.update({
                ...segment,
                ...testers,
                name,
                expectedRevision: 1,
              })
            ),
            isDefect(broken.segments.delete(segment)),
            isDefect(
              broken.segments.saveConfig({
                ...environment,
                config: withMembers("ada"),
                expectedRevision: 0,
                segmentId,
              })
            ),
          ],
          { concurrency: 1 }
        );
      });

      const undone = yield* writes.pipe(
        Effect.provide(Services.pipe(Layer.provide(brokenAudit)), {
          local: true,
        })
      );

      assert.deepStrictEqual(
        undone,
        Arr.makeBy(19, () => true)
      );

      const afterFailures = yield* everything;

      assert.deepStrictEqual(afterFailures, before);
    })
  );
});
