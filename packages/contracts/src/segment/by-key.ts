import * as Schema from "effect/Schema";
import * as Struct from "effect/Struct";

import { EnvironmentIdSchema, ProjectIdSchema } from "#contracts/id.ts";
import { KeySchema } from "#contracts/key.ts";
import { MentionedPeopleSchema } from "#contracts/user/person-name.ts";

import { ListedSegmentSchema } from "./listed.ts";
import { ProjectSegmentSchema } from "./segment.ts";

/** A segment that somebody asked for by its key. `people` are the last person who changed it in each environment. The `digest` names all of that, and `version` the state of the project that it is from. */
export const FoundSegmentSchema = Schema.TaggedStruct("Segment", {
  digest: Schema.String,
  people: MentionedPeopleSchema,
  segment: ListedSegmentSchema,
  version: Schema.String,
});

/** In this `version` of the project, no segment has the key. */
export const NoSegmentSchema = Schema.TaggedStruct("NoSegment", {
  version: Schema.String,
});

/** The most keys that one question can have. */
export const mostKeys = 1000;

/** A question for the segments with these `keys`, in one environment. */
export const SegmentsQuestionSchema = Schema.Struct({
  environmentId: EnvironmentIdSchema,
  keys: Schema.Array(KeySchema).check(Schema.isMaxLength(mostKeys)),
  projectId: ProjectIdSchema,
});

/** What a rule needs to know of a segment. The `revision` is that of its members in the environment of the question, and 0 until somebody saves them there. */
export const RuleSegmentSchema = Schema.Struct({
  ...Struct.pick(ProjectSegmentSchema.fields, ["id", "key", "name"]),
  revision: Schema.Natural,
});

/** The segments that somebody asked for by their keys. A key without a segment is missing here. */
export const SegmentsByKeySchema = Schema.Struct({
  segments: Schema.Array(RuleSegmentSchema),
  /** How many segments the project has. */
  total: Schema.Natural,
  /** It names the state of the project that the answer is from. */
  version: Schema.String,
});
