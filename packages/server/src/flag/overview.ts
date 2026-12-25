import type { FlagOverviewSchema } from "@louver/contracts/flag/overview";
import type { EnvironmentId, ProjectId } from "@louver/contracts/id";
import { ProjectNotFound } from "@louver/contracts/project/project";
import type { FlagConfig } from "@louver/core/ruleset/flag";
import { Database } from "@louver/db/database";
import { eq, getColumns } from "drizzle-orm";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Struct from "effect/Struct";

import { isCurrentRevision, unconfigured } from "../ruleset/current-config.ts";

const summaryOf = ({ rules, targets, ...config }: FlagConfig) => ({
  ...Struct.pick(config, ["on", "offVariant", "fallthrough"]),
  rules: rules.length,
  targets: targets.length,
});

/** Reads all flags of a project with an overview of each environment. It does not check the role of the caller. */
export const flagOverviewReader = Effect.gen(function* () {
  const { select, snapshot, tables } = yield* Database;
  const { environments, flagConfigs, flagRevisions, flags, projects } = tables;

  const environmentsOf = Effect.fnUntraced(function* (projectId: ProjectId) {
    const rows = yield* select({ id: environments.id })
      .from(projects)
      .leftJoin(environments, eq(environments.projectId, projects.id))
      .where(eq(projects.id, projectId))
      .orderBy(environments.id);

    return rows.length === 0
      ? yield* new ProjectNotFound({ projectId })
      : Arr.flatMap(rows, ({ id }) => (id === null ? [] : [id]));
  });

  return Effect.fnUntraced(function* (projectId: ProjectId) {
    const environmentIds = yield* environmentsOf(projectId);

    const found = yield* select(Struct.omit(getColumns(flags), ["salt"]))
      .from(flags)
      .where(eq(flags.projectId, projectId))
      .orderBy(flags.id);

    const revisions = yield* select(getColumns(flagRevisions))
      .from(flags)
      .innerJoin(flagConfigs, eq(flagConfigs.flagId, flags.id))
      .innerJoin(flagRevisions, isCurrentRevision(tables))
      .where(eq(flags.projectId, projectId));

    const configured = new Map(
      Arr.map(revisions, (row) => [`${row.flagId} ${row.environmentId}`, row])
    );

    return Arr.map(found, (flag) => {
      const inEnvironment = (environmentId: EnvironmentId) => {
        const row = configured.get(`${flag.id} ${environmentId}`);

        return row === undefined
          ? {
              environmentId,
              revision: 0,
              ...summaryOf(unconfigured(flag.defaultVariants)),
            }
          : {
              environmentId,
              lastChange: Struct.pick(row, ["actorId", "createdAt"]),
              revision: row.revision,
              ...summaryOf(row.config),
            };
      };

      return {
        ...flag,
        environments: Arr.map(environmentIds, (id) => inEnvironment(id)),
      } satisfies typeof FlagOverviewSchema.Type;
    });
  }, snapshot);
});
