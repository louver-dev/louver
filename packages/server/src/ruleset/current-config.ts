import type { DefaultVariantsSchema } from "@louver/contracts/flag/flag";
import type { FlagConfig } from "@louver/core/ruleset/flag";
import type { Segment } from "@louver/core/ruleset/segment";
import type { Tables } from "@louver/db/database";
import type { AnyColumn } from "drizzle-orm";
import { and, eq } from "drizzle-orm";

interface RevisionColumns {
  readonly environmentId: AnyColumn;
  readonly revision: AnyColumn;
}

const isSameRevision = (config: RevisionColumns, saved: RevisionColumns) =>
  and(
    eq(saved.environmentId, config.environmentId),
    eq(saved.revision, config.revision)
  );

/** Joins a row of `flagConfigs` with the one revision that it serves. Use it in the `where` after a `crossJoin` of `flagRevisions`: SQLite then finds the config first. With an `innerJoin`, it can read all old revisions of each flag instead. A `leftJoin` is also fine if the `where` has no condition on `flagRevisions`. */
export const isCurrentRevision = ({
  flagConfigs,
  flagRevisions,
}: Pick<Tables, "flagConfigs" | "flagRevisions">) =>
  and(
    eq(flagRevisions.flagId, flagConfigs.flagId),
    isSameRevision(flagConfigs, flagRevisions)
  );

/** The config of a flag that nobody has configured in an environment. */
export const unconfigured = ({ off, on }: typeof DefaultVariantsSchema.Type) =>
  ({
    on: false,
    offVariant: off,
    targets: [],
    rules: [],
    fallthrough: { type: "variant", variant: on },
  }) satisfies FlagConfig;

/** Joins a row of `segmentConfigs` with the one revision that it serves. Use it like `isCurrentRevision`. */
export const isCurrentSegmentRevision = ({
  segmentConfigs,
  segmentRevisions,
}: Pick<Tables, "segmentConfigs" | "segmentRevisions">) =>
  and(
    eq(segmentRevisions.segmentId, segmentConfigs.segmentId),
    isSameRevision(segmentConfigs, segmentRevisions)
  );

/** The config of a segment that nobody has configured in an environment. Nobody is in it. */
export const emptySegment: Segment = { excluded: [], included: [], rules: [] };
