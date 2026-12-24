import type { EnvironmentId, ProjectId } from "@louver/contracts/id";
import type { Forbidden, ProjectRole } from "@louver/contracts/project/access";
import type { ProjectSchema } from "@louver/contracts/project/project";
import { ProjectNotFound } from "@louver/contracts/project/project";
import { ChangeSignal } from "@louver/db/change-signal";
import type { TransactionError } from "@louver/db/database";
import { Database } from "@louver/db/database";
import { and, eq, sql } from "drizzle-orm";
import type { EffectDrizzleQueryError as QueryFailed } from "drizzle-orm/effect-core/errors";
import * as Arr from "effect/Array";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import { requireRole, requireVisible } from "./access.ts";

/** Reads and changes what belongs to a project, after it checked the role of the caller. */
export class ProjectRows extends Context.Service<
  ProjectRows,
  {
    /** Runs a query. Fails with `ProjectNotFound` if the project does not exist, or if the caller has no role in it. */
    readonly listOfProject: <Row, E>(
      projectId: ProjectId,
      query: Effect.Effect<readonly Row[], E>
    ) => Effect.Effect<readonly Row[], ProjectNotFound>;
    /** Runs a change in a transaction. Changes of the same project run one after another. */
    readonly writeProject: <A, E, R>(
      projectId: ProjectId,
      needs: ProjectRole,
      write: (project: typeof ProjectSchema.Type) => Effect.Effect<A, E, R>
    ) => Effect.Effect<A, Forbidden | ProjectNotFound | TransactionError<E>, R>;
    /** Gives one or all environments of a project a new version, so that the SDKs load the flags again. */
    readonly raiseVersions: (
      projectId: ProjectId,
      environmentId?: EnvironmentId
    ) => Effect.Effect<void, QueryFailed>;
    /** Like `raiseVersions`. Fails if only admins can change one of the environments and the caller is not an admin. */
    readonly changeServed: (
      projectId: ProjectId,
      environmentId?: EnvironmentId
    ) => Effect.Effect<void, Forbidden | ProjectNotFound | QueryFailed>;
  }
>()("@louver/server/project/rows/ProjectRows") {
  static readonly layer = Layer.effect(
    this,
    Effect.gen(function* () {
      const { announce } = yield* ChangeSignal;
      const { select, tables, transaction, update } = yield* Database;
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
        );

      const listOfProject = Effect.fnUntraced(function* <Row, E>(
        projectId: ProjectId,
        query: Effect.Effect<readonly Row[], E>
      ) {
        yield* requireVisible(projectId);

        const rows = yield* Effect.orDie(query);

        if (rows.length > 0) {
          return rows;
        }

        const found = yield* select({ id: projects.id })
          .from(projects)
          .where(eq(projects.id, projectId))
          .pipe(Effect.orDie);

        return found.length === 0
          ? yield* new ProjectNotFound({ projectId })
          : rows;
      });

      const raiseVersions = (
        projectId: ProjectId,
        environmentId?: EnvironmentId
      ) =>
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
          .returning({
            adminsOnly: environments.adminsOnly,
            id: environments.id,
          })
          .pipe(
            Effect.tap((changed) => announce(Arr.map(changed, ({ id }) => id)))
          );

      const changeServed = Effect.fnUntraced(function* (
        projectId: ProjectId,
        environmentId?: EnvironmentId
      ) {
        const changed = yield* raiseVersions(projectId, environmentId);

        return yield* Arr.some(changed, ({ adminsOnly }) => adminsOnly)
          ? requireRole(projectId, "admin")
          : Effect.void;
      });

      return ProjectRows.of({
        changeServed,
        listOfProject,
        raiseVersions,
        writeProject,
      });
    })
  );
}
