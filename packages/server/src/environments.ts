import type {
  EnvironmentRefSchema,
  EnvironmentSchema,
} from "@louver/contracts/environment";
import { EnvironmentNotFound } from "@louver/contracts/environment";
import type { ProjectId } from "@louver/contracts/id";
import { EnvironmentIdSchema } from "@louver/contracts/id";
import { KeyTaken } from "@louver/contracts/key";
import { ProjectNotFound } from "@louver/contracts/project";
import { Database } from "@louver/db/database";
import { and, eq } from "drizzle-orm";
import { Context, DateTime, Effect, Layer } from "effect";
import { SecureRandom, layerWebCrypto } from "effect/crypto/SecureRandom";

import { Audit, events } from "#server/audit.ts";
import { makeProjectWrites } from "#server/project-writes.ts";

export class Environments extends Context.Service<
  Environments,
  {
    readonly list: (
      projectId: ProjectId
    ) => Effect.Effect<
      readonly (typeof EnvironmentSchema.Type)[],
      ProjectNotFound
    >;
    readonly create: (
      input: Pick<typeof EnvironmentSchema.Type, "key" | "name" | "projectId">
    ) => Effect.Effect<
      typeof EnvironmentSchema.Type,
      KeyTaken | ProjectNotFound
    >;
    readonly rename: (
      input: typeof EnvironmentRefSchema.Type &
        Pick<typeof EnvironmentSchema.Type, "name">
    ) => Effect.Effect<
      typeof EnvironmentSchema.Type,
      EnvironmentNotFound | ProjectNotFound
    >;
    readonly delete: (
      environment: typeof EnvironmentRefSchema.Type
    ) => Effect.Effect<void, EnvironmentNotFound | ProjectNotFound>;
  }
>()("@louver/server/environments") {
  static readonly layer = Layer.effect(
    this,
    Effect.gen(function* () {
      const db = yield* Database;
      const audit = yield* Audit;
      const { uuidV7 } = yield* SecureRandom;
      const { raiseVersions, writeProject } = yield* makeProjectWrites;
      const { environments, projects } = db.tables;

      const isEnvironment = ({
        environmentId,
        projectId,
      }: typeof EnvironmentRefSchema.Type) =>
        and(
          eq(environments.id, environmentId),
          eq(environments.projectId, projectId)
        );

      return Environments.of({
        list: Effect.fn("Environments.list")(function* (projectId) {
          const rows = yield* db
            .select({ environment: environments })
            .from(projects)
            .leftJoin(environments, eq(environments.projectId, projects.id))
            .where(eq(projects.id, projectId))
            .orderBy(environments.id)
            .pipe(Effect.orDie);

          return rows.length === 0
            ? yield* new ProjectNotFound({ projectId })
            : rows.flatMap(({ environment }) => environment ?? []);
        }),

        create: Effect.fn("Environments.create")(({ key, name, projectId }) =>
          writeProject(projectId, () =>
            Effect.gen(function* () {
              const environment = {
                createdAt: yield* DateTime.nowAsDate,
                id: EnvironmentIdSchema.make(yield* uuidV7()),
                version: 1,
                key,
                name,
                projectId,
              };

              yield* db.expectUnique(
                db.insert(environments).values(environment)
              );
              yield* audit.record(
                events["environment.created"].make({
                  environmentId: environment.id,
                  projectId,
                })
              );

              return environment;
            })
          ).pipe(Effect.catchTag("UniqueViolation", () => new KeyTaken()))
        ),

        rename: Effect.fn("Environments.rename")(
          ({ environmentId, name, projectId }) =>
            writeProject(projectId, () =>
              Effect.gen(function* () {
                const [environment] = yield* db
                  .update(environments)
                  .set({ name })
                  .where(isEnvironment({ environmentId, projectId }))
                  .returning();

                if (environment === undefined) {
                  return yield* new EnvironmentNotFound({ environmentId });
                }

                yield* audit.record(
                  events["environment.renamed"].make({
                    environmentId,
                    projectId,
                  })
                );

                return environment;
              })
            )
        ),

        delete: Effect.fn("Environments.delete")(
          ({ environmentId, projectId }) =>
            writeProject(projectId, () =>
              Effect.gen(function* () {
                yield* raiseVersions(projectId, environmentId);

                const deleted = yield* db
                  .delete(environments)
                  .where(isEnvironment({ environmentId, projectId }))
                  .returning({ id: environments.id });

                if (deleted.length === 0) {
                  return yield* new EnvironmentNotFound({ environmentId });
                }

                return yield* audit.record(
                  events["environment.deleted"].make({
                    environmentId,
                    projectId,
                  })
                );
              })
            )
        ),
      });
    })
  ).pipe(Layer.provide(layerWebCrypto));
}
