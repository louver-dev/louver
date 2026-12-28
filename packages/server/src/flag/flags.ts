import type {
  CurrentConfigSchema,
  FlagConfigRefSchema,
  FlagRevisionSchema,
} from "@louver/contracts/flag/config";
import { RevisionConflict } from "@louver/contracts/flag/config";
import type {
  FlagDetailsSchema,
  FlagRefSchema,
  ProjectFlagSchema,
  VariantInUse,
} from "@louver/contracts/flag/flag";
import { FlagNotFound } from "@louver/contracts/flag/flag";
import type { ProjectId } from "@louver/contracts/id";
import { FlagIdSchema } from "@louver/contracts/id";
import type {
  InvalidConfig,
  InvalidFlag,
} from "@louver/contracts/invalid-input";
import { KeyTaken } from "@louver/contracts/key";
import type { Forbidden } from "@louver/contracts/project/access";
import type { EnvironmentNotFound } from "@louver/contracts/project/environment";
import type { ProjectNotFound } from "@louver/contracts/project/project";
import { Database } from "@louver/db/database";
import { and, eq, getColumns } from "drizzle-orm";
import * as Arr from "effect/Array";
import * as Context from "effect/Context";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Struct from "effect/Struct";

import { Audit, events } from "../audit/audit.ts";
import { requireVisible } from "../project/access.ts";
import { ProjectRows } from "../project/rows.ts";
import { FlagConfigs } from "./configs.ts";
import { decodeDetails, servesTheSame } from "./details.ts";
import type { EvaluateFlag } from "./evaluator.ts";
import { flagEvaluator } from "./evaluator.ts";
import type { FlagOverview } from "./overview.ts";
import { flagOverviewReader } from "./overview.ts";
import type { FlagPage, FlagPageInput } from "./page.ts";
import { flagPageReader } from "./page.ts";

const idsOf = (variants: (typeof ProjectFlagSchema.Type)["variants"]) =>
  new Set(Arr.map(variants, ({ id }) => id));

type FlagMissing = FlagNotFound | ProjectNotFound;

type ConfigNotFound = EnvironmentNotFound | FlagMissing;

type CreateRefused = Forbidden | InvalidFlag | KeyTaken;

type WriteRefused = Forbidden | RevisionConflict;

type UpdateRefused = InvalidFlag | VariantInUse | WriteRefused;

export class Flags extends Context.Service<
  Flags,
  {
    readonly list: (
      projectId: ProjectId
    ) => Effect.Effect<
      readonly (typeof ProjectFlagSchema.Type)[],
      ProjectNotFound
    >;
    /** Returns every flag with what each environment serves. Do not call it in a transaction of your app, because a change at the same time can then mix old and new flags. */
    readonly overview: (
      projectId: ProjectId
    ) => Effect.Effect<readonly FlagOverview[], ProjectNotFound>;
    /** Returns at most 50 flags, sorted by key. With `search`, only those that have every word of it in their key, name or tags. For the next page, pass the same `search` and `nextAfter` as `after`. Do not call it in a transaction of your app, because a change at the same time can then mix old and new flags. */
    readonly page: (
      input: FlagPageInput
    ) => Effect.Effect<FlagPage, ProjectNotFound>;
    readonly get: (
      flag: typeof FlagRefSchema.Type
    ) => Effect.Effect<typeof ProjectFlagSchema.Type, FlagMissing>;
    readonly create: (
      input: typeof FlagDetailsSchema.Type &
        Pick<typeof ProjectFlagSchema.Type, "key" | "projectId">
    ) => Effect.Effect<
      typeof ProjectFlagSchema.Type,
      CreateRefused | ProjectNotFound
    >;
    readonly update: (
      input: typeof FlagRefSchema.Type &
        typeof FlagDetailsSchema.Type & { readonly expectedRevision: number }
    ) => Effect.Effect<
      typeof ProjectFlagSchema.Type,
      FlagMissing | UpdateRefused
    >;
    readonly delete: (
      flag: typeof FlagRefSchema.Type
    ) => Effect.Effect<void, FlagMissing | Forbidden>;
    readonly getConfig: (
      ref: typeof FlagConfigRefSchema.Type
    ) => Effect.Effect<typeof CurrentConfigSchema.Type, ConfigNotFound>;
    readonly saveConfig: (
      input: typeof FlagConfigRefSchema.Type &
        Pick<typeof CurrentConfigSchema.Type, "config"> & {
          readonly expectedRevision: number;
        }
    ) => Effect.Effect<
      typeof CurrentConfigSchema.Type,
      ConfigNotFound | InvalidConfig | WriteRefused
    >;
    /** Returns the newest saved configurations below the revision `before`, newest first. There are at most 20, and fewer if they are large, so a short page is not the end: older ones exist until you have revision 1. */
    readonly history: (
      input: typeof FlagConfigRefSchema.Type & { readonly before?: number }
    ) => Effect.Effect<
      readonly (typeof FlagRevisionSchema.Type)[],
      ConfigNotFound
    >;
    /** Returns the variant that an environment serves to a context, and why. Do not call it in a transaction of your app, because a change at the same time can then mix old and new rules. */
    readonly evaluate: EvaluateFlag;
  }
>()("@louver/server/flag/flags") {
  static readonly layer = Layer.effect(
    this,
    Effect.gen(function* () {
      const db = yield* Database;
      const audit = yield* Audit;
      const { uuidV4, uuidV7 } = yield* SecureRandom.SecureRandom;

      const { changeServed, listOfProject, raiseVersions, writeProject } =
        yield* ProjectRows;

      const configs = yield* FlagConfigs;
      const evaluate = yield* flagEvaluator;
      const readOverview = yield* flagOverviewReader;
      const readPage = yield* flagPageReader;
      const { flags } = db.tables;

      const columns = Struct.omit(getColumns(flags), ["salt"]);

      const find = Effect.fnUntraced(function* ({
        flagId,
        projectId,
      }: typeof FlagRefSchema.Type) {
        const [flag] = yield* db
          .select(columns)
          .from(flags)
          .where(and(eq(flags.id, flagId), eq(flags.projectId, projectId)));

        return flag ?? (yield* new FlagNotFound({ flagId }));
      });

      return Flags.of({
        list: Effect.fn("Flags.list")((projectId) =>
          listOfProject(
            projectId,
            db
              .select(columns)
              .from(flags)
              .where(eq(flags.projectId, projectId))
              .orderBy(flags.id)
          )
        ),

        overview: Effect.fn("Flags.overview")((projectId) =>
          Effect.andThen(requireVisible(projectId), readOverview(projectId))
        ),

        page: Effect.fn("Flags.page")((input) =>
          Effect.andThen(requireVisible(input.projectId), readPage(input))
        ),

        get: Effect.fn("Flags.get")(
          (flag) => Effect.andThen(requireVisible(flag.projectId), find(flag)),
          Effect.catchTag("EffectDrizzleQueryError", Effect.die)
        ),

        create: Effect.fn("Flags.create")(({ key, projectId, ...details }) =>
          writeProject(
            projectId,
            "editor",
            Effect.gen(function* () {
              const uuid = yield* uuidV7();

              const flag = {
                ...(yield* decodeDetails(projectId, details)),
                createdAt: yield* DateTime.nowAsDate,
                id: FlagIdSchema.make(uuid),
                revision: 1,
                key,
                projectId,
              };

              yield* db.expectUnique(
                db.insert(flags).values({ ...flag, salt: yield* uuidV4() })
              );

              yield* raiseVersions(projectId);

              yield* audit.record(
                events["flag.created"].make({
                  flagId: flag.id,
                  key,
                  projectId,
                })
              );

              return flag;
            })
          ).pipe(Effect.catchTag("UniqueViolation", () => new KeyTaken()))
        ),

        update: Effect.fn("Flags.update")(
          ({ expectedRevision, flagId, projectId, ...details }) =>
            writeProject(
              projectId,
              "editor",
              Effect.gen(function* () {
                const current = yield* find({ flagId, projectId });
                const { revision: currentRevision } = current;

                if (currentRevision !== expectedRevision) {
                  return yield* new RevisionConflict({ currentRevision });
                }

                const changes = {
                  ...(yield* decodeDetails(projectId, details, current)),
                  revision: currentRevision + 1,
                };

                const next = { ...current, ...changes };

                const removed = idsOf(current.variants).difference(
                  idsOf(next.variants)
                );

                yield* configs.requireUnused(flagId, removed);

                yield* db
                  .update(flags)
                  .set(changes)
                  .where(eq(flags.id, flagId));

                if (!servesTheSame(current, next)) {
                  yield* changeServed(projectId);
                }

                yield* audit.record(
                  events["flag.updated"].make({
                    key: current.key,
                    flagId,
                    projectId,
                  })
                );

                return next;
              })
            )
        ),

        delete: Effect.fn("Flags.delete")(({ flagId, projectId }) =>
          writeProject(
            projectId,
            "editor",
            Effect.gen(function* () {
              const { key } = yield* find({ flagId, projectId });

              yield* db.delete(flags).where(eq(flags.id, flagId));

              yield* changeServed(projectId);

              yield* audit.record(
                events["flag.deleted"].make({ flagId, key, projectId })
              );
            })
          )
        ),

        getConfig: Effect.fn("Flags.getConfig")(
          function* (ref) {
            yield* requireVisible(ref.projectId);

            const { config, revision } = yield* configs.read(ref);

            return { config, revision };
          },
          Effect.catchTag("EffectDrizzleQueryError", Effect.die)
        ),

        saveConfig: Effect.fn("Flags.saveConfig")(configs.save),

        history: Effect.fn("Flags.history")(
          (input) =>
            Effect.andThen(
              requireVisible(input.projectId),
              configs.history(input)
            ),
          Effect.catchTag("EffectDrizzleQueryError", Effect.die)
        ),

        evaluate: Effect.fn("Flags.evaluate")((input) =>
          Effect.andThen(requireVisible(input.projectId), evaluate(input))
        ),
      });
    })
  ).pipe(
    Layer.provide([
      FlagConfigs.layer,
      ProjectRows.layer,
      SecureRandom.layerWebCrypto,
    ])
  );
}
