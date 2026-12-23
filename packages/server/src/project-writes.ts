import type { EnvironmentId, ProjectId } from "@louver/contracts/id";
import type { ProjectSchema } from "@louver/contracts/project";
import { ProjectNotFound } from "@louver/contracts/project";
import { ChangeSignal } from "@louver/db/change-signal";
import { Database } from "@louver/db/database";
import { and, eq, sql } from "drizzle-orm";
import { Effect } from "effect";

export const makeProjectWrites = Effect.gen(function* () {
  const { announce } = yield* ChangeSignal;
  const { tables, transaction, update } = yield* Database;
  const { environments, projects } = tables;

  const lockProject = Effect.fnUntraced(function* (projectId: ProjectId) {
    const [project] = yield* update(projects)
      .set({ name: sql`${projects.name}` })
      .where(eq(projects.id, projectId))
      .returning();

    return project ?? (yield* new ProjectNotFound({ projectId }));
  });

  const writeProject = <A, E, R>(
    projectId: ProjectId,
    write: (project: typeof ProjectSchema.Type) => Effect.Effect<A, E, R>
  ) =>
    transaction(Effect.flatMap(lockProject(projectId), write)).pipe(
      Effect.catchTag("EffectDrizzleQueryError", Effect.die)
    );

  const raiseVersions = (projectId: ProjectId, environmentId?: EnvironmentId) =>
    update(environments)
      .set({ version: sql`${environments.version} + 1` })
      .where(
        and(
          eq(environments.projectId, projectId),
          environmentId === undefined
            ? undefined
            : eq(environments.id, environmentId)
        )
      )
      .returning({ id: environments.id })
      .pipe(Effect.flatMap((changed) => announce(changed.map(({ id }) => id))));

  return { raiseVersions, writeProject };
});
