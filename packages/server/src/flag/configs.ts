import type {
  CurrentConfigSchema,
  FlagConfigRefSchema,
  FlagRevisionSchema,
} from "@louver/contracts/flag/config";
import { RevisionConflict } from "@louver/contracts/flag/config";
import { FlagNotFound, VariantInUse } from "@louver/contracts/flag/flag";
import type { FlagIdSchema } from "@louver/contracts/id";
import { InvalidConfig } from "@louver/contracts/invalid-input";
import type { Forbidden } from "@louver/contracts/project/access";
import type { EnvironmentSchema } from "@louver/contracts/project/environment";
import { EnvironmentNotFound } from "@louver/contracts/project/environment";
import { ProjectNotFound } from "@louver/contracts/project/project";
import { findVariantUses } from "@louver/contracts/ruleset/flag";
import { RulesetSchema } from "@louver/contracts/ruleset/ruleset";
import type { Flag } from "@louver/core/ruleset/flag";
import { Database } from "@louver/db/database";
import { and, desc, eq, lt } from "drizzle-orm";
import type { EffectDrizzleQueryError as QueryFailed } from "drizzle-orm/effect-core/errors";
import * as Arr from "effect/Array";
import * as Context from "effect/Context";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Record from "effect/Record";
import * as Schema from "effect/Schema";

import { Actor } from "../audit/actor.ts";
import { Audit, events } from "../audit/audit.ts";
import { issuesOf } from "../input/issues.ts";
import { ProjectRows } from "../project/rows.ts";
import {
  emptySegment,
  isCurrentRevision,
  unconfigured,
} from "../ruleset/current-config.ts";

const historyPageSize = 20;

const decodeRuleset = Schema.decodeEffect(RulesetSchema, { errors: "all" });
const placeOfFlag = ["flags", "flag"];

const requireValid = (flag: Flag, segmentKeys: readonly string[]) =>
  decodeRuleset({
    version: 0,
    flags: { flag },
    segments: Record.fromIterableWith(segmentKeys, (key) => [
      key,
      emptySegment,
    ]),
  }).pipe(
    Effect.mapError(
      (invalid) => new InvalidConfig({ issues: issuesOf(invalid, placeOfFlag) })
    )
  );

type ConfigRef = typeof FlagConfigRefSchema.Type;

type CurrentConfig = typeof CurrentConfigSchema.Type;

type WriteRefused = Forbidden | RevisionConflict;

type NotFound = EnvironmentNotFound | FlagNotFound | ProjectNotFound;

/** The configuration of a flag in each environment. Only `save` checks the role of the caller. */
export class FlagConfigs extends Context.Service<
  FlagConfigs,
  {
    /** Returns the current configuration. A flag that nobody has configured is off and has revision 0. */
    readonly read: (ref: ConfigRef) => Effect.Effect<
      CurrentConfig & {
        readonly environmentKey: (typeof EnvironmentSchema.Type)["key"];
        readonly flag: Pick<Flag, "clientSide" | "salt" | "variants"> & {
          readonly key: string;
        };
      },
      NotFound | QueryFailed
    >;
    /** Returns one page of the saved revisions, newest first. */
    readonly history: (
      ref: ConfigRef & { readonly before?: number }
    ) => Effect.Effect<
      readonly (typeof FlagRevisionSchema.Type)[],
      NotFound | QueryFailed
    >;
    /** Fails if the current configuration of an environment uses one of the variants. */
    readonly requireUnused: (
      flagId: typeof FlagIdSchema.Type,
      variants: ReadonlySet<string>
    ) => Effect.Effect<void, QueryFailed | VariantInUse>;
    readonly save: (
      input: ConfigRef &
        Pick<CurrentConfig, "config"> & { readonly expectedRevision: number }
    ) => Effect.Effect<CurrentConfig, InvalidConfig | NotFound | WriteRefused>;
  }
>()("@louver/server/flag/configs/FlagConfigs") {
  static readonly layer = Layer.effect(
    this,
    Effect.gen(function* () {
      const { insert, select, tables } = yield* Database;
      const audit = yield* Audit;
      const { changeServed, writeProject } = yield* ProjectRows;

      const {
        environments,
        flagConfigs,
        flagRevisions,
        flags,
        projects,
        segments,
      } = tables;

      const read = Effect.fnUntraced(function* ({
        environmentId,
        flagId,
        projectId,
      }: ConfigRef) {
        const [row] = yield* select({
          config: flagRevisions.config,
          environmentKey: environments.key,
          flag: flags,
          revision: flagRevisions.revision,
        })
          .from(projects)
          .leftJoin(
            flags,
            and(eq(flags.id, flagId), eq(flags.projectId, projects.id))
          )
          .leftJoin(
            environments,
            and(
              eq(environments.id, environmentId),
              eq(environments.projectId, projects.id)
            )
          )
          .leftJoin(
            flagConfigs,
            and(
              eq(flagConfigs.flagId, flags.id),
              eq(flagConfigs.environmentId, environments.id)
            )
          )
          .leftJoin(flagRevisions, isCurrentRevision(tables))
          .where(eq(projects.id, projectId));

        if (row === undefined) {
          return yield* new ProjectNotFound({ projectId });
        }

        const { config, environmentKey, flag, revision } = row;

        if (flag === null) {
          return yield* new FlagNotFound({ flagId });
        }

        if (environmentKey === null) {
          return yield* new EnvironmentNotFound({ environmentId });
        }

        return {
          config: config ?? unconfigured(flag.defaultVariants),
          revision: revision ?? 0,
          environmentKey,
          flag,
        };
      });

      const history = Effect.fnUntraced(function* (
        ref: ConfigRef & { readonly before?: number }
      ) {
        yield* read(ref);

        const { before = Number.MAX_SAFE_INTEGER, environmentId, flagId } = ref;

        return yield* select({
          actorId: flagRevisions.actorId,
          config: flagRevisions.config,
          createdAt: flagRevisions.createdAt,
          revision: flagRevisions.revision,
        })
          .from(flagRevisions)
          .where(
            and(
              eq(flagRevisions.flagId, flagId),
              eq(flagRevisions.environmentId, environmentId),
              lt(flagRevisions.revision, before)
            )
          )
          .orderBy(desc(flagRevisions.revision))
          .limit(historyPageSize);
      });

      const write = Effect.fnUntraced(function* ({
        config,
        expectedRevision,
        ...ref
      }: ConfigRef &
        Pick<CurrentConfig, "config"> & { readonly expectedRevision: number }) {
        const {
          environmentKey,
          flag,
          revision: currentRevision,
        } = yield* read(ref);

        if (currentRevision !== expectedRevision) {
          return yield* new RevisionConflict({ currentRevision });
        }

        const { clientSide, salt, variants } = flag;

        const { environmentId, flagId, projectId } = ref;

        const known = yield* select({ key: segments.key })
          .from(segments)
          .where(eq(segments.projectId, projectId));

        yield* requireValid(
          { ...config, clientSide, salt, variants },
          Arr.map(known, ({ key }) => key)
        );

        const revision = currentRevision + 1;

        yield* insert(flagRevisions).values({
          actorId: yield* Actor,
          createdAt: yield* DateTime.nowAsDate,
          config,
          environmentId,
          flagId,
          revision,
        });

        yield* insert(flagConfigs)
          .values({ environmentId, flagId, revision })
          .onConflictDoUpdate({
            set: { revision },
            target: [flagConfigs.flagId, flagConfigs.environmentId],
          });

        yield* changeServed(projectId, environmentId);

        yield* audit.record(
          events["flagConfig.saved"].make({
            ...ref,
            environmentKey,
            key: flag.key,
            revision,
          })
        );

        return { config, revision };
      });

      const requireUnused = Effect.fnUntraced(function* (
        flagId: typeof FlagIdSchema.Type,
        variants: ReadonlySet<string>
      ) {
        const configs = yield* select({
          config: flagRevisions.config,
          environmentId: flagConfigs.environmentId,
        })
          .from(flagConfigs)
          .crossJoin(flagRevisions)
          .where(and(eq(flagConfigs.flagId, flagId), isCurrentRevision(tables)))
          .orderBy(flagConfigs.environmentId);

        const uses = Arr.flatMap(configs, ({ config, environmentId }) => {
          const used = new Set(
            Arr.map(findVariantUses(config), ({ variant }) => variant)
          );

          return Array.from(used.intersection(variants), (variant) => ({
            environmentId,
            variant,
          }));
        });

        return yield* uses.length === 0
          ? Effect.void
          : new VariantInUse({ uses });
      });

      return FlagConfigs.of({
        history,
        read,
        requireUnused,
        save: (input) => writeProject(input.projectId, "editor", write(input)),
      });
    })
  ).pipe(Layer.provide(ProjectRows.layer));
}
