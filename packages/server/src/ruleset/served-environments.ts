import type { EnvironmentId, ProjectId } from "@louver/contracts/id";
import { ProjectNotFound } from "@louver/contracts/project/project";
import { Database } from "@louver/db/database";
import { eq } from "drizzle-orm";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";

/** An environment and the id of its rules. Each change of what it serves gives it another `rulesId`, and a restored backup never has the `rulesId` of other rules. */
export interface ServedEnvironment {
  readonly id: EnvironmentId;
  readonly rulesId: string;
}

export const rulesIdOf = ({
  version,
  versionId,
}: {
  readonly version: number;
  readonly versionId: string;
}) => `${versionId} ${version}`;

/** Reads the environments of a project in the order of their ids. */
export const environmentsReader = Effect.gen(function* () {
  const db = yield* Database;
  const { environments, projects } = db.tables;

  return Effect.fnUntraced(function* (projectId: ProjectId) {
    const rows = yield* db
      .select({
        id: environments.id,
        version: environments.version,
        versionId: environments.versionId,
      })
      .from(projects)
      .leftJoin(environments, eq(environments.projectId, projects.id))
      .where(eq(projects.id, projectId))
      .orderBy(environments.id);

    if (rows.length === 0) {
      return yield* new ProjectNotFound({ projectId });
    }

    return Arr.flatMap(rows, ({ id, version, versionId }) =>
      id === null || version === null || versionId === null
        ? []
        : [{ id, rulesId: rulesIdOf({ version, versionId }) }]
    ) satisfies readonly ServedEnvironment[];
  });
});
