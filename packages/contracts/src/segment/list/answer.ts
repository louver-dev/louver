import * as Schema from "effect/Schema";
import * as Struct from "effect/Struct";

import { ProjectPageSchema } from "#contracts/list/answer.ts";
import { ProjectSegmentSchema } from "#contracts/segment/segment.ts";

/** A segment as a list shows it, in one environment. `included`, `excluded` and `rules` count as in `SegmentOverviewSchema`, and `uses` counts the flags whose current rules use the segment. */
export const SegmentRowSchema = Schema.Struct({
  ...Struct.pick(ProjectSegmentSchema.fields, ["id", "key", "name"]),
  /** When somebody saved who is in the segment. It is missing until somebody does that. */
  changedAt: Schema.OptionFromOptionalKey(Schema.Date),
  /** The name of the person who did that, unless it was a program. */
  changedBy: Schema.OptionFromOptionalKey(Schema.String),
  excluded: Schema.Natural,
  included: Schema.Natural,
  rules: Schema.Natural,
  uses: Schema.Natural,
});

/** The first rows of a list of segments. */
export const SegmentPageSchema = Schema.TaggedStruct("Page", {
  ...ProjectPageSchema.fields,
  rows: Schema.Array(SegmentRowSchema),
});
