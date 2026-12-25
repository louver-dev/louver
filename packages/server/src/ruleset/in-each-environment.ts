import type { EnvironmentId, ProjectId } from "@louver/contracts/id";
import { ProjectNotFound } from "@louver/contracts/project/project";
import { Database } from "@louver/db/database";
import { eq } from "drizzle-orm";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Struct from "effect/Struct";

/** Reads the environments of a project. The result is a function that shows what a flag or a segment has in each of them. */
export const eachEnvironmentReader = Effect.gen(function* () {
  const { select, tables } = yield* Database;
  const { environments, projects } = tables;

  return Effect.fnUntraced(function* (projectId: ProjectId) {
    const rows = yield* select({ id: environments.id })
      .from(projects)
      .leftJoin(environments, eq(environments.projectId, projects.id))
      .where(eq(projects.id, projectId))
      .orderBy(environments.id);

    if (rows.length === 0) {
      return yield* new ProjectNotFound({ projectId });
    }

    const environmentIds = Arr.flatMapNullishOr(rows, ({ id }) => id);

    return <Config, Summary extends object>(
      saved: readonly {
        readonly actorId: string | null;
        readonly config: Config;
        readonly createdAt: Date;
        readonly environmentId: EnvironmentId;
        readonly revision: number;
      }[],
      summaryOf: (config: Config | undefined) => Summary
    ) => {
      const byEnvironment = new Map(
        Arr.map(saved, (row) => [row.environmentId, row])
      );

      return Arr.map(environmentIds, (environmentId) => {
        const row = byEnvironment.get(environmentId);

        return row === undefined
          ? { environmentId, revision: 0, ...summaryOf(undefined) }
          : {
              environmentId,
              lastChange: Struct.pick(row, ["actorId", "createdAt"]),
              revision: row.revision,
              ...summaryOf(row.config),
            };
      });
    };
  });
});
