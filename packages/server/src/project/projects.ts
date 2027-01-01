import type { ProjectId } from "@louver/contracts/id";
import { ProjectIdSchema } from "@louver/contracts/id";
import { KeyTaken } from "@louver/contracts/key";
import type { EntityKey } from "@louver/contracts/key";
import type { ProjectByKeySchema } from "@louver/contracts/list/projects/answer";
import { Forbidden } from "@louver/contracts/project/access";
import type { ProjectSchema } from "@louver/contracts/project/project";
import {
  InvalidProject,
  NewProjectSchema,
  ProjectNotFound,
} from "@louver/contracts/project/project";
import { Database } from "@louver/db/database";
import { eq, getColumns } from "drizzle-orm";
import * as Arr from "effect/Array";
import * as Context from "effect/Context";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";
import * as Struct from "effect/Struct";

import { Audit, events } from "#server/audit/audit.ts";
import { issuesOf } from "#server/input/issues.ts";

import { currentRoles, requireOwner } from "./access.ts";
import { requireSession } from "./caller-session.ts";
import { environmentAdder } from "./new-environment.ts";
import { ProjectRows } from "./rows.ts";

const onlyVisible = <Row extends { readonly id: ProjectId }, R>(
  rows: Effect.Effect<readonly Row[], never, R>
) =>
  Effect.zipWith(rows, currentRoles, (all, roles) =>
    roles === "everything" ? all : Arr.filter(all, ({ id }) => roles.has(id))
  );

const decodeProject = Schema.decodeEffect(NewProjectSchema, { errors: "all" });

export class Projects extends Context.Service<
  Projects,
  {
    /** The project with this key, if the caller can see it. */
    readonly byKey: (question: {
      readonly key: EntityKey;
    }) => Effect.Effect<typeof ProjectByKeySchema.Type>;
    /** All projects that the caller can see, the oldest first. */
    readonly list: Effect.Effect<readonly (typeof ProjectSchema.Type)[]>;
    /** Creates a project and its first `environments`, or nothing if one of them is not valid. */
    readonly create: (
      input: typeof NewProjectSchema.Type
    ) => Effect.Effect<
      typeof ProjectSchema.Type,
      Forbidden | InvalidProject | KeyTaken
    >;
    readonly rename: (
      input: Pick<typeof ProjectSchema.Type, "name"> & {
        readonly projectId: ProjectId;
      }
    ) => Effect.Effect<typeof ProjectSchema.Type, Forbidden | ProjectNotFound>;
    readonly delete: (
      projectId: ProjectId
    ) => Effect.Effect<void, Forbidden | ProjectNotFound>;
  }
>()("@louver/server/project/projects") {
  static readonly layer = Layer.effect(
    this,
    Effect.gen(function* () {
      const db = yield* Database;
      const audit = yield* Audit;
      const { uuidV7 } = yield* SecureRandom.SecureRandom;
      const addEnvironment = yield* environmentAdder;
      const { raiseVersions, writeProject } = yield* ProjectRows;
      const { projects } = db.tables;
      const columns = Struct.omit(getColumns(projects), ["versionId"]);

      return Projects.of({
        list: db
          .select(columns)
          .from(projects)
          .orderBy(projects.id)
          .pipe(Effect.orDie, onlyVisible, Effect.withSpan("Projects.list")),

        byKey: Effect.fn("Projects.byKey")(({ key }) =>
          db
            .select(columns)
            .from(projects)
            .where(eq(projects.key, key))
            .pipe(
              Effect.orDie,
              onlyVisible,
              Effect.map((found) => ({ project: Arr.head(found) }))
            )
        ),

        create: Effect.fn("Projects.create")(
          function* (input) {
            yield* requireSession(() => new Forbidden({ needs: "owner" }));

            yield* requireOwner;

            const {
              environments = [],
              key,
              name,
            } = yield* decodeProject(input).pipe(
              Effect.mapError(
                (invalid) => new InvalidProject({ issues: issuesOf(invalid) })
              )
            );

            const uuid = yield* uuidV7();

            const project = {
              createdAt: yield* DateTime.nowAsDate,
              id: ProjectIdSchema.make(uuid),
              key,
              name,
            };

            yield* db.expectUnique(db.insert(projects).values(project));

            yield* audit.record(
              events["project.created"].make({ key, projectId: project.id })
            );

            yield* Effect.forEach(
              environments,
              (environment) =>
                addEnvironment({ ...environment, projectId: project.id }),
              { concurrency: 1, discard: true }
            );

            return project;
          },
          (write) => db.transaction(write),
          Effect.catchTag("UniqueViolation", () => new KeyTaken())
        ),

        rename: Effect.fn("Projects.rename")(({ name, projectId }) =>
          writeProject(
            projectId,
            "admin",
            Effect.gen(function* () {
              const [renamed] = yield* db
                .update(projects)
                .set({ name })
                .where(eq(projects.id, projectId))
                .returning(columns);

              if (renamed === undefined) {
                return yield* new ProjectNotFound({ projectId });
              }

              yield* audit.record(
                events["project.renamed"].make({ key: renamed.key, projectId })
              );

              return renamed;
            })
          )
        ),

        delete: Effect.fn("Projects.delete")((projectId) =>
          writeProject(
            projectId,
            "admin",
            Effect.gen(function* () {
              yield* raiseVersions(projectId);

              const [deleted] = yield* db
                .delete(projects)
                .where(eq(projects.id, projectId))
                .returning({ key: projects.key });

              if (deleted === undefined) {
                return yield* new ProjectNotFound({ projectId });
              }

              return yield* audit.record(
                events["project.deleted"].make({ key: deleted.key, projectId })
              );
            })
          )
        ),
      });
    })
  ).pipe(Layer.provide([ProjectRows.layer, SecureRandom.layerWebCrypto]));
}
