import * as Schema from "effect/Schema";

import { ListedSegmentSchema } from "./listed.ts";

/** A segment that somebody asked for by its key. The `digest` names what is in it, and `version` the state of the project that it is from. */
export const FoundSegmentSchema = Schema.TaggedStruct("Segment", {
  digest: Schema.String,
  segment: ListedSegmentSchema,
  version: Schema.String,
});

/** In this `version` of the project, no segment has the key. */
export const NoSegmentSchema = Schema.TaggedStruct("NoSegment", {
  version: Schema.String,
});
