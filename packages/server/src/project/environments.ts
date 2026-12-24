import type { ProjectId } from "@louver/contracts/id";
import { EnvironmentIdSchema } from "@louver/contracts/id";
import { KeyTaken } from "@louver/contracts/key";
import type { Forbidden } from "@louver/contracts/project/access";
import type {
  EnvironmentRefSchema,
  EnvironmentSchema,
} from "@louver/contracts/project/environment";
import { EnvironmentNotFound } from "@louver/contracts/project/environment";
import type { ProjectNotFound } from "@louver/contracts/project/project";
import { Database } from "@louver/db/database";
import { and, eq } from "drizzle-orm";
import * as Context from "effect/Context";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import { Audit, events } from "../audit/audit.ts";
import { ProjectRows } from "./rows.ts";

type EnvironmentMissing = EnvironmentNotFound | Forbidden | ProjectNotFound;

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
      Forbidden | KeyTaken | ProjectNotFound
    >;
    readonly rename: (
      input: typeof EnvironmentRefSchema.Type &
        Pick<typeof EnvironmentSchema.Type, "name">
    ) => Effect.Effect<typeof EnvironmentSchema.Type, EnvironmentMissing>;
    /** If `adminsOnly` is `true`, only admins can change the flags that the environment serves. Editors can still create flags. New flags are off. */
    readonly setAdminsOnly: (
      input: typeof EnvironmentRefSchema.Type &
        Pick<typeof EnvironmentSchema.Type, "adminsOnly">
    ) => Effect.Effect<typeof EnvironmentSchema.Type, EnvironmentMissing>;
    readonly delete: (
      environment: typeof EnvironmentRefSchema.Type
    ) => Effect.Effect<void, EnvironmentMissing>;
  }
>()("@louver/server/project/environments") {
  static readonly layer = Layer.effect(
    this,
    Effect.gen(function* () {
      const db = yield* Database;
      const audit = yield* Audit;
      const { uuidV7 } = yield* SecureRandom.SecureRandom;
      const { listOfProject, raiseVersions, writeProject } = yield* ProjectRows;
      const { environments } = db.tables;

      const isEnvironment = ({
        environmentId,
        projectId,
      }: typeof EnvironmentRefSchema.Type) =>
        and(
          eq(environments.id, environmentId),
          eq(environments.projectId, projectId)
        );

      const change = (
        ref: typeof EnvironmentRefSchema.Type,
        changes: Partial<
          Pick<typeof EnvironmentSchema.Type, "adminsOnly" | "name">
        >,
        event: Parameters<typeof audit.record>[0]
      ) =>
        writeProject(
          ref.projectId,
          "admin",
          Effect.gen(function* () {
            const { environmentId } = ref;

            const [environment] = yield* db
              .update(environments)
              .set(changes)
              .where(isEnvironment(ref))
              .returning();

            if (environment === undefined) {
              return yield* new EnvironmentNotFound({ environmentId });
            }

            yield* audit.record(event);

            return environment;
          })
        );

      return Environments.of({
        list: Effect.fn("Environments.list")((projectId) =>
          listOfProject(
            projectId,
            db
              .select()
              .from(environments)
              .where(eq(environments.projectId, projectId))
              .orderBy(environments.id)
          )
        ),

        create: Effect.fn("Environments.create")(({ key, name, projectId }) =>
          writeProject(
            projectId,
            "admin",
            Effect.gen(function* () {
              const uuid = yield* uuidV7();

              const environment = {
                adminsOnly: false,
                createdAt: yield* DateTime.nowAsDate,
                id: EnvironmentIdSchema.make(uuid),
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

        rename: Effect.fn("Environments.rename")(({ name, ...ref }) =>
          change(ref, { name }, events["environment.renamed"].make(ref))
        ),

        setAdminsOnly: Effect.fn("Environments.setAdminsOnly")(
          ({ adminsOnly, ...ref }) =>
            change(
              ref,
              { adminsOnly },
              events["environment.adminsOnlySet"].make({ ...ref, adminsOnly })
            )
        ),

        delete: Effect.fn("Environments.delete")(
          ({ environmentId, projectId }) =>
            writeProject(
              projectId,
              "admin",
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
  ).pipe(Layer.provide([ProjectRows.layer, SecureRandom.layerWebCrypto]));
}
