import { RevisionConflict } from "@louver/contracts/flag/config";
import type { EnvironmentId, ProjectId } from "@louver/contracts/id";
import type { ProjectRole } from "@louver/contracts/project/access";
import { Forbidden } from "@louver/contracts/project/access";
import { ProjectNotFound } from "@louver/contracts/project/project";
import { ChangeSignal } from "@louver/db/change-signal";
import type { TransactionError } from "@louver/db/database";
import { Database } from "@louver/db/database";
import type { AnyColumn, SQL } from "drizzle-orm";
import { and, eq, sql } from "drizzle-orm";
import type { EffectDrizzleQueryError as QueryFailed } from "drizzle-orm/effect-core/errors";
import * as Arr from "effect/Array";
import * as Context from "effect/Context";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import { requireRole, requireVisible } from "./access.ts";
import { requireSession } from "./caller-session.ts";

/** The revision that a change gets. Fails with `RevisionConflict` if somebody else saved after the caller read the `expected` revision. Read `current` in `writeProject`, where nobody else can change it. */
export const nextRevision = ({
  current,
  expected,
}: {
  readonly current: number;
  readonly expected: number;
}) =>
  current === expected
    ? Effect.succeed(current + 1)
    : new RevisionConflict({ currentRevision: current });

/** A table whose rows belong to projects. */
interface ProjectTable {
  readonly id: AnyColumn;
  readonly projectId: AnyColumn;
}

/** A query without a condition, such as `select().from(flags)`. */
interface ProjectQuery<Row, E> {
  readonly where: (isInProject: SQL) => {
    readonly orderBy: (id: AnyColumn) => Effect.Effect<readonly Row[], E>;
  };
}

/** Reads and changes what belongs to a project, after it checked the role of the caller. */
export class ProjectRows extends Context.Service<
  ProjectRows,
  {
    /** Returns all rows of a `query` that belong to the project, the oldest first. Fails with `ProjectNotFound` if the project does not exist, or if the caller has no role in it. */
    readonly listOfProject: <Row, E>(
      projectId: ProjectId,
      table: ProjectTable,
      query: ProjectQuery<Row, E>
    ) => Effect.Effect<readonly Row[], ProjectNotFound>;
    /** Runs a change in a transaction and announces the project. Changes of the same project run one after another. */
    readonly writeProject: <A, E, R>(
      projectId: ProjectId,
      needs: ProjectRole,
      change: Effect.Effect<A, E, R>
    ) => Effect.Effect<A, Forbidden | ProjectNotFound | TransactionError<E>, R>;
    /** Gives a project a new version and announces it, so that open pages load it again. Call this in the transaction that makes the change. It does not check the role of the caller. */
    readonly renewProject: (
      projectId: ProjectId
    ) => Effect.Effect<void, ProjectNotFound | QueryFailed>;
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
      const db = yield* Database;
      const { environments, projects } = db.tables;
      const { uuidV4 } = yield* SecureRandom.SecureRandom;

      const lockProject = Effect.fnUntraced(function* (projectId: ProjectId) {
        const [project] = yield* db
          .update(projects)
          .set({ versionId: yield* uuidV4() })
          .where(eq(projects.id, projectId))
          .returning();

        return project ?? (yield* new ProjectNotFound({ projectId }));
      });

      const renewProject = Effect.fnUntraced(function* (projectId: ProjectId) {
        yield* lockProject(projectId);

        yield* announce([projectId]);
      });

      const writeProject = <A, E, R>(
        projectId: ProjectId,
        needs: ProjectRole,
        change: Effect.Effect<A, E, R>
      ) =>
        db.transaction(
          lockProject(projectId).pipe(
            Effect.tap(() => requireSession(() => new Forbidden({ needs }))),
            Effect.tap(() => requireRole(projectId, needs)),
            Effect.andThen(change),
            Effect.tap(() => announce([projectId]))
          )
        );

      const listOfProject = Effect.fnUntraced(function* <Row, E>(
        projectId: ProjectId,
        table: ProjectTable,
        query: ProjectQuery<Row, E>
      ) {
        yield* requireVisible(projectId);

        const rows = yield* query
          .where(eq(table.projectId, projectId))
          .orderBy(table.id)
          .pipe(Effect.orDie);

        if (rows.length > 0) {
          return rows;
        }

        const found = yield* db
          .select({ id: projects.id })
          .from(projects)
          .where(eq(projects.id, projectId))
          .pipe(Effect.orDie);

        return found.length === 0
          ? yield* new ProjectNotFound({ projectId })
          : rows;
      });

      const raiseVersions = Effect.fnUntraced(function* (
        projectId: ProjectId,
        environmentId?: EnvironmentId
      ) {
        const changed = yield* db
          .update(environments)
          .set({
            version: sql`${environments.version} + 1`,
            versionId: yield* uuidV4(),
          })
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
          });

        yield* announce(Arr.map(changed, ({ id }) => id));

        return changed;
      });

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
        renewProject,
        writeProject,
      });
    })
  ).pipe(Layer.provide(SecureRandom.layerWebCrypto));
}
