import type { FlagOverviewSchema } from "@louver/contracts/flag/overview";
import type { ProjectId } from "@louver/contracts/id";
import type { FlagConfig } from "@louver/core/ruleset/flag";
import { Database } from "@louver/db/database";
import { and, eq, getColumns } from "drizzle-orm";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Struct from "effect/Struct";

import { isCurrentRevision, unconfigured } from "../ruleset/current-config.ts";
import { eachEnvironmentReader } from "../ruleset/in-each-environment.ts";

export type FlagOverview = typeof FlagOverviewSchema.Type;

const summaryOf = ({ rules, targets, ...config }: FlagConfig) => ({
  ...Struct.pick(config, ["on", "offVariant", "fallthrough"]),
  rules: rules.length,
  targets: Arr.countBy(targets, ({ keys }) => keys.length > 0),
});

/** Reads all flags of a project with an overview of each environment. It does not check the role of the caller. */
export const flagOverviewReader = Effect.gen(function* () {
  const { select, snapshot, tables } = yield* Database;
  const { flagConfigs, flagRevisions, flags } = tables;
  const readEnvironments = yield* eachEnvironmentReader;

  return Effect.fnUntraced(function* (projectId: ProjectId) {
    const inEachEnvironment = yield* readEnvironments(projectId);

    const found = yield* select(Struct.omit(getColumns(flags), ["salt"]))
      .from(flags)
      .where(eq(flags.projectId, projectId))
      .orderBy(flags.id);

    const revisions = yield* select(getColumns(flagRevisions))
      .from(flags)
      .innerJoin(flagConfigs, eq(flagConfigs.flagId, flags.id))
      .crossJoin(flagRevisions)
      .where(and(eq(flags.projectId, projectId), isCurrentRevision(tables)));

    const saved = Map.groupBy(revisions, ({ flagId }) => flagId);

    return Arr.map(
      found,
      (flag) =>
        ({
          ...flag,
          environments: inEachEnvironment(
            saved.get(flag.id) ?? [],
            (config = unconfigured(flag.defaultVariants)) => summaryOf(config)
          ),
        }) satisfies FlagOverview
    );
  }, snapshot);
});
