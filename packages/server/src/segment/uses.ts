import type { ProjectSegmentSchema } from "@louver/contracts/segment/segment";
import { SegmentInUse } from "@louver/contracts/segment/segment";
import type { FlagConfig } from "@louver/core/ruleset/flag";
import { Database } from "@louver/db/database";
import { eq } from "drizzle-orm";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Struct from "effect/Struct";

import { isCurrentRevision } from "../ruleset/current-config.ts";

const usesSegment = ({ rules }: FlagConfig, key: string) =>
  Arr.some(rules, ({ conditions }) =>
    Arr.some(
      conditions,
      (condition) => condition.type === "segment" && condition.segment === key
    )
  );

/** Creates a check that fails if the current configuration of a flag uses the segment. */
export const segmentUseCheck = Effect.gen(function* () {
  const { select, tables } = yield* Database;
  const { flagConfigs, flagRevisions, flags } = tables;

  return Effect.fnUntraced(function* ({
    key,
    projectId,
  }: Pick<typeof ProjectSegmentSchema.Type, "key" | "projectId">) {
    const configs = yield* select({
      config: flagRevisions.config,
      environmentId: flagConfigs.environmentId,
      flagId: flagConfigs.flagId,
    })
      .from(flags)
      .innerJoin(flagConfigs, eq(flagConfigs.flagId, flags.id))
      .innerJoin(flagRevisions, isCurrentRevision(tables))
      .where(eq(flags.projectId, projectId))
      .orderBy(flagConfigs.flagId, flagConfigs.environmentId);

    const uses = Arr.filter(configs, ({ config }) => usesSegment(config, key));

    return yield* uses.length === 0
      ? Effect.void
      : new SegmentInUse({
          uses: Arr.map(uses, Struct.pick(["environmentId", "flagId"])),
        });
  });
});
