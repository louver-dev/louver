import type { ProjectId } from "@louver/contracts/id";
import type { FlagConfig } from "@louver/core/ruleset/flag";
import { Database } from "@louver/db/database";
import { and, eq } from "drizzle-orm";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";

import { isCurrentRevision } from "../ruleset/current-config.ts";

const segmentsIn = ({ rules }: FlagConfig) =>
  new Set(
    Arr.flatMap(rules, ({ conditions }) =>
      Arr.flatMap(conditions, (condition) =>
        condition.type === "segment" ? [condition.segment] : []
      )
    )
  );

/** Reads the current rules of all flags in a project. The result is a function that finds the flags that use the segment with a key. */
export const segmentUsesReader = Effect.gen(function* () {
  const { select, tables } = yield* Database;
  const { flagConfigs, flagRevisions, flags } = tables;

  return Effect.fnUntraced(function* (projectId: ProjectId) {
    const rows = yield* select({
      config: flagRevisions.config,
      environmentId: flagConfigs.environmentId,
      flagId: flagConfigs.flagId,
    })
      .from(flags)
      .innerJoin(flagConfigs, eq(flagConfigs.flagId, flags.id))
      .crossJoin(flagRevisions)
      .where(and(eq(flags.projectId, projectId), isCurrentRevision(tables)))
      .orderBy(flagConfigs.flagId, flagConfigs.environmentId);

    const flagsWithSegments = Arr.map(rows, ({ config, ...use }) => ({
      segments: segmentsIn(config),
      use,
    }));

    return (key: string) =>
      Arr.flatMap(flagsWithSegments, ({ segments, use }) =>
        segments.has(key) ? [use] : []
      );
  });
});
