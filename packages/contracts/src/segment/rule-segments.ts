import * as Arr from "effect/Array";
import * as HashSet from "effect/HashSet";
import * as Struct from "effect/Struct";

import { revisionIn } from "#contracts/ruleset/revision-in.ts";

import type { SegmentsByKeySchema, SegmentsQuestionSchema } from "./by-key.ts";
import type { ProjectSegmentSchema } from "./segment.ts";

/** Answers a question about the segments of rules. `segments` are all that the project has. */
export const ruleSegmentsOf = (
  segments: readonly (Parameters<typeof revisionIn>[0] &
    Pick<typeof ProjectSegmentSchema.Type, "id" | "key" | "name">)[],
  {
    environmentId,
    keys,
  }: Pick<typeof SegmentsQuestionSchema.Type, "environmentId" | "keys">
) => {
  const wanted = HashSet.fromIterable(keys);

  return {
    segments: Arr.map(
      Arr.filter(segments, ({ key }) => HashSet.has(wanted, key)),
      (segment) => ({
        ...Struct.pick(segment, ["id", "key", "name"]),
        revision: revisionIn(segment, environmentId),
      })
    ),
    total: segments.length,
  } satisfies Omit<typeof SegmentsByKeySchema.Type, "version">;
};
