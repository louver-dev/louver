import type { FlagConfigRefSchema } from "@louver/contracts/flag/config";
import { FlagNotFound, VariantInUse } from "@louver/contracts/flag/flag";
import { InvalidConfig } from "@louver/contracts/invalid-input";
import { EnvironmentNotFound } from "@louver/contracts/project/environment";
import { ProjectNotFound } from "@louver/contracts/project/project";
import { findVariantUses } from "@louver/contracts/ruleset/flag";
import { RulesetSchema } from "@louver/contracts/ruleset/ruleset";
import type { Flag, FlagConfig } from "@louver/core/ruleset/flag";
import { Database } from "@louver/db/database";
import { and, eq } from "drizzle-orm";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Record from "effect/Record";
import * as Schema from "effect/Schema";
import * as Struct from "effect/Struct";

import { events } from "#server/audit/audit.ts";
import { issuesOf } from "#server/input/issues.ts";
import { configStore } from "#server/ruleset/config-store.ts";
import {
  emptySegment,
  isCurrentRevision,
  unconfigured,
} from "#server/ruleset/current-config.ts";
import { savedFlags } from "#server/ruleset/current-revisions.ts";

const decodeRuleset = Schema.decodeEffect(RulesetSchema, { errors: "all" });
const placeOfFlag = ["flags", "flag"];

type ConfigRef = typeof FlagConfigRefSchema.Type;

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

/**
 * The configuration of a flag in each environment.
 *
 * - `read`: a flag that nobody has configured is off and has revision 0.
 * - `requireUnused`: fails if the current configuration of an environment uses one of the variants.
 */
export const flagConfigStore = Effect.gen(function* () {
  const db = yield* Database;

  const {
    environments,
    flagConfigs,
    flagRevisions,
    flags,
    projects,
    segments,
  } = db.tables;

  const read = Effect.fnUntraced(function* ({
    environmentId,
    flagId,
    projectId,
  }: ConfigRef) {
    const [row] = yield* db
      .select({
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
      .leftJoin(flagRevisions, isCurrentRevision(db.tables))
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

  const check = Effect.fnUntraced(function* (
    config: FlagConfig,
    { flag }: Effect.Success<ReturnType<typeof read>>,
    { projectId }: ConfigRef
  ) {
    const known = yield* db
      .select({ key: segments.key })
      .from(segments)
      .where(eq(segments.projectId, projectId));

    yield* requireValid(
      { ...config, ...Struct.pick(flag, ["clientSide", "salt", "variants"]) },
      Arr.map(known, ({ key }) => key)
    );

    return config;
  });

  const store = yield* configStore({
    check,
    read,
    eventOf: (ref: ConfigRef, { environmentKey, flag }, revision) =>
      events["flagConfig.saved"].make({
        ...Struct.pick(ref, ["environmentId", "flagId", "projectId"]),
        environmentKey,
        key: flag.key,
        revision,
      }),
    idOf: ({ flagId }) => flagId,
    tables: savedFlags(db.tables),
  });

  const requireUnused = Effect.fnUntraced(function* (
    flagId: ConfigRef["flagId"],
    variants: ReadonlySet<string>
  ) {
    const configs = yield* db
      .select({
        config: flagRevisions.config,
        environmentId: flagConfigs.environmentId,
      })
      .from(flagConfigs)
      .crossJoin(flagRevisions)
      .where(and(eq(flagConfigs.flagId, flagId), isCurrentRevision(db.tables)))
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

    return yield* uses.length === 0 ? Effect.void : new VariantInUse({ uses });
  });

  return { ...store, read, requireUnused };
});
