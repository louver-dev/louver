import type { FlagOverviewSchema } from "@louver/contracts/flag/overview";
import type { ProjectId } from "@louver/contracts/id";
import type { FlagConfig } from "@louver/core/ruleset/flag";
import { Database } from "@louver/db/database";
import { eq, getColumns } from "drizzle-orm";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Struct from "effect/Struct";

import { unconfigured } from "#server/ruleset/current-config.ts";
import {
  currentRevisionsReader,
  savedFlags,
} from "#server/ruleset/current-revisions.ts";
import {
  inEachEnvironment,
  showSaved,
  visibleItems,
} from "#server/ruleset/in-each-environment.ts";
import { environmentsReader } from "#server/ruleset/served-environments.ts";

export type FlagOverview = typeof FlagOverviewSchema.Type;

const summaryOf = ({ rules, targets, ...config }: FlagConfig) => ({
  ...Struct.pick(config, ["on", "offVariant", "fallthrough"]),
  rules: rules.length,
  targets: Arr.countBy(targets, ({ keys }) => keys.length > 0),
});

/** Reads all flags of a project with an overview of each environment. Pass the `revisions` that it returned last, and it loads only the configurations that somebody saved since then. It does not check the role of the caller. */
export const flagOverviewReader = Effect.gen(function* () {
  const { select, snapshot, tables } = yield* Database;
  const { flags } = tables;
  const readEnvironments = yield* environmentsReader;

  const readRevisions = yield* currentRevisionsReader(
    savedFlags,
    showSaved(summaryOf)
  );

  return Effect.fnUntraced(function* (
    projectId: ProjectId,
    before?: Effect.Success<ReturnType<typeof readRevisions>>
  ) {
    const environments = yield* readEnvironments(projectId);

    const found = yield* select(Struct.omit(getColumns(flags), ["salt"]))
      .from(flags)
      .where(eq(flags.projectId, projectId))
      .orderBy(flags.id);

    const revisions = yield* readRevisions({ environments, projectId }, before);

    const items = Arr.map(
      found,
      (flag) =>
        ({
          ...flag,
          environments: inEachEnvironment(
            revisions,
            flag.id,
            summaryOf(unconfigured(flag.defaultVariants))
          ),
        }) satisfies FlagOverview
    );

    return { items, revisions };
  }, snapshot);
});

/** Like `flagOverviewReader`, for a caller. It fails with `ProjectNotFound` if the caller has no role in the project. */
export const visibleFlagsReader = Effect.map(flagOverviewReader, visibleItems);
