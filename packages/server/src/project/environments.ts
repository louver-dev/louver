import type { ProjectId } from "@louver/contracts/id";
import type { KeyTaken } from "@louver/contracts/key";
import type { Forbidden } from "@louver/contracts/project/access";
import type {
  EnvironmentRefSchema,
  EnvironmentSchema,
} from "@louver/contracts/project/environment";
import {
  EnvironmentNotFound,
  NameTaken,
  comparableName,
} from "@louver/contracts/project/environment";
import type { ProjectNotFound } from "@louver/contracts/project/project";
import { Database } from "@louver/db/database";
import { and, eq, getColumns } from "drizzle-orm";
import * as Arr from "effect/Array";
import * as Context from "effect/Context";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Struct from "effect/Struct";

import { Audit, events } from "../audit/audit.ts";
import { environmentAdder } from "./new-environment.ts";
import { ProjectRows } from "./rows.ts";

type NotCreated = Forbidden | KeyTaken | ProjectNotFound;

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
    ) => Effect.Effect<typeof EnvironmentSchema.Type, NameTaken | NotCreated>;
    readonly rename: (
      input: typeof EnvironmentRefSchema.Type &
        Pick<typeof EnvironmentSchema.Type, "name">
    ) => Effect.Effect<
      typeof EnvironmentSchema.Type,
      EnvironmentMissing | NameTaken
    >;
    /** If `adminsOnly` is `true`, only admins can change the flags and the segments that the environment serves. Editors can still create both. New flags are off, and new segments are empty. */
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
      const addEnvironment = yield* environmentAdder;
      const { listOfProject, raiseVersions, writeProject } = yield* ProjectRows;
      const { environments } = db.tables;
      const columns = Struct.omit(getColumns(environments), ["versionId"]);

      const isEnvironment = ({
        environmentId,
        projectId,
      }: typeof EnvironmentRefSchema.Type) =>
        and(
          eq(environments.id, environmentId),
          eq(environments.projectId, projectId)
        );

      const idsWithName = Effect.fnUntraced(function* (
        projectId: ProjectId,
        name: string
      ) {
        const known = yield* db
          .select({ id: environments.id, name: environments.name })
          .from(environments)
          .where(eq(environments.projectId, projectId));

        return Arr.flatMap(known, (other) =>
          comparableName(other.name) === comparableName(name) ? [other.id] : []
        );
      });

      const change = Effect.fnUntraced(function* (
        ref: typeof EnvironmentRefSchema.Type,
        changes: Partial<
          Pick<typeof EnvironmentSchema.Type, "adminsOnly" | "name">
        >,
        eventOf: (
          about: typeof EnvironmentRefSchema.Type &
            Pick<typeof EnvironmentSchema.Type, "key">
        ) => Parameters<typeof audit.record>[0]
      ) {
        const { environmentId } = ref;

        const [environment] = yield* db
          .update(environments)
          .set(changes)
          .where(isEnvironment(ref))
          .returning(columns);

        if (environment === undefined) {
          return yield* new EnvironmentNotFound({ environmentId });
        }

        yield* audit.record(eventOf({ ...ref, key: environment.key }));

        return environment;
      });

      return Environments.of({
        list: Effect.fn("Environments.list")((projectId) =>
          listOfProject(
            projectId,
            db
              .select(columns)
              .from(environments)
              .where(eq(environments.projectId, projectId))
              .orderBy(environments.id)
          )
        ),

        create: Effect.fn("Environments.create")((input) =>
          writeProject(
            input.projectId,
            "admin",
            Effect.gen(function* () {
              const created = yield* addEnvironment(input);
              const same = yield* idsWithName(input.projectId, input.name);

              return same.length > 1 ? yield* new NameTaken() : created;
            })
          )
        ),

        rename: Effect.fn("Environments.rename")(({ name, ...ref }) =>
          writeProject(
            ref.projectId,
            "admin",
            Effect.gen(function* () {
              const same = yield* idsWithName(ref.projectId, name);

              if (same.length > 0 && !Arr.contains(same, ref.environmentId)) {
                return yield* new NameTaken();
              }

              return yield* change(ref, { name }, (about) =>
                events["environment.renamed"].make(about)
              );
            })
          )
        ),

        setAdminsOnly: Effect.fn("Environments.setAdminsOnly")(
          ({ adminsOnly, ...ref }) =>
            writeProject(
              ref.projectId,
              "admin",
              change(ref, { adminsOnly }, (about) =>
                events["environment.adminsOnlySet"].make({
                  ...about,
                  adminsOnly,
                })
              )
            )
        ),

        delete: Effect.fn("Environments.delete")(
          ({ environmentId, projectId }) =>
            writeProject(
              projectId,
              "admin",
              Effect.gen(function* () {
                yield* raiseVersions(projectId, environmentId);

                const [deleted] = yield* db
                  .delete(environments)
                  .where(isEnvironment({ environmentId, projectId }))
                  .returning({ key: environments.key });

                if (deleted === undefined) {
                  return yield* new EnvironmentNotFound({ environmentId });
                }

                return yield* audit.record(
                  events["environment.deleted"].make({
                    key: deleted.key,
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
