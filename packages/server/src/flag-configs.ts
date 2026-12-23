import { EnvironmentNotFound } from "@louver/contracts/environment";
import { findVariantUses } from "@louver/contracts/flag";
import type { FlagConfigRefSchema } from "@louver/contracts/flag-config";
import { InvalidConfig, RevisionConflict } from "@louver/contracts/flag-config";
import type { FlagIdSchema } from "@louver/contracts/id";
import { ProjectNotFound } from "@louver/contracts/project";
import { FlagNotFound, VariantInUse } from "@louver/contracts/project-flag";
import { RulesetSchema } from "@louver/contracts/ruleset";
import type { Flag, FlagConfig } from "@louver/core/flag";
import { Database } from "@louver/db/database";
import { and, desc, eq, lt } from "drizzle-orm";
import { DateTime, Effect, Predicate, Schema, SchemaIssue } from "effect";

import { Actor } from "#server/actor.ts";
import { Audit, events } from "#server/audit.ts";
import { makeProjectWrites } from "#server/project-writes.ts";
import { unconfigured } from "#server/unconfigured.ts";

const historyPageSize = 20;

const decodeRuleset = Schema.decodeEffect(RulesetSchema, { errors: "all" });
const listIssues = SchemaIssue.makeFormatterStandardSchemaV1();
const isPathPart = Predicate.or(Predicate.isString, Predicate.isNumber);
const placeOfFlag = ["flags", "flag"];

const requireValid = (flag: Flag) =>
  decodeRuleset({ version: 0, flags: { flag }, segments: {} }).pipe(
    Effect.mapError(
      ({ issue }) =>
        new InvalidConfig({
          issues: listIssues(issue).issues.map(({ message, path = [] }) => ({
            message,
            path: path
              .slice(placeOfFlag.length)
              .filter((part) => isPathPart(part)),
          })),
        })
    )
  );

export const makeFlagConfigs = Effect.gen(function* () {
  const { insert, select, tables } = yield* Database;
  const audit = yield* Audit;
  const { changeServed, writeProject } = yield* makeProjectWrites;
  const { environments, flagConfigs, flagRevisions, flags, projects } = tables;

  const isCurrentRevision = and(
    eq(flagRevisions.flagId, flagConfigs.flagId),
    eq(flagRevisions.environmentId, flagConfigs.environmentId),
    eq(flagRevisions.revision, flagConfigs.revision)
  );

  const read = Effect.fnUntraced(function* ({
    environmentId,
    flagId,
    projectId,
  }: typeof FlagConfigRefSchema.Type) {
    const [row] = yield* select({
      config: flagRevisions.config,
      environmentId: environments.id,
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
      .leftJoin(flagRevisions, isCurrentRevision)
      .where(eq(projects.id, projectId));

    if (row === undefined) {
      return yield* new ProjectNotFound({ projectId });
    }

    const { config, flag, revision } = row;

    if (flag === null) {
      return yield* new FlagNotFound({ flagId });
    }

    if (row.environmentId === null) {
      return yield* new EnvironmentNotFound({ environmentId });
    }

    return {
      config: config ?? unconfigured(flag.defaultVariants),
      revision: revision ?? 0,
      flag,
    };
  });

  const history = Effect.fnUntraced(function* (
    ref: typeof FlagConfigRefSchema.Type & { readonly before?: number }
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
  }: typeof FlagConfigRefSchema.Type & {
    readonly config: FlagConfig;
    readonly expectedRevision: number;
  }) {
    const { flag, revision: currentRevision } = yield* read(ref);

    if (currentRevision !== expectedRevision) {
      return yield* new RevisionConflict({ currentRevision });
    }

    const { clientSide, salt, variants } = flag;
    yield* requireValid({ ...config, clientSide, salt, variants });

    const { environmentId, flagId, projectId } = ref;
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
    yield* audit.record(events["flagConfig.saved"].make({ ...ref, revision }));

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
      .innerJoin(flagRevisions, isCurrentRevision)
      .where(eq(flagConfigs.flagId, flagId))
      .orderBy(flagConfigs.environmentId);

    const uses = configs.flatMap(({ config, environmentId }) => {
      const used = new Set(
        findVariantUses(config).map(({ variant }) => variant)
      );

      return Array.from(used.intersection(variants), (variant) => ({
        environmentId,
        variant,
      }));
    });

    return yield* uses.length === 0 ? Effect.void : new VariantInUse({ uses });
  });

  return {
    history,
    read,
    requireUnused,
    save: (input: Parameters<typeof write>[0]) =>
      writeProject(input.projectId, "editor", () => write(input)),
  };
});
