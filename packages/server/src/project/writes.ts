import type { ProjectRole } from "@louver/contracts/access";
import type { EnvironmentId, ProjectId } from "@louver/contracts/id";
import type { ProjectSchema } from "@louver/contracts/project";
import { ProjectNotFound } from "@louver/contracts/project";
import { ChangeSignal } from "@louver/db/change-signal";
import { Database } from "@louver/db/database";
import { and, eq, sql } from "drizzle-orm";
import * as Effect from "effect/Effect";

import { requireRole } from "~/project/access.ts";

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
    needs: ProjectRole,
    write: (project: typeof ProjectSchema.Type) => Effect.Effect<A, E, R>
  ) =>
    transaction(
      lockProject(projectId).pipe(
        Effect.tap(() => requireRole(projectId, needs)),
        Effect.flatMap(write)
      )
    ).pipe(Effect.catchTag("EffectDrizzleQueryError", Effect.die));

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
      .returning({ adminsOnly: environments.adminsOnly, id: environments.id })
      .pipe(Effect.tap((changed) => announce(changed.map(({ id }) => id))));

  const changeServed = Effect.fnUntraced(function* (
    projectId: ProjectId,
    environmentId?: EnvironmentId
  ) {
    const changed = yield* raiseVersions(projectId, environmentId);

    return yield* changed.some(({ adminsOnly }) => adminsOnly)
      ? requireRole(projectId, "admin")
      : Effect.void;
  });

  return { changeServed, raiseVersions, writeProject };
});
