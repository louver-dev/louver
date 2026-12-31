import * as Schema from "effect/Schema";
import * as Struct from "effect/Struct";

import { FlagConfigRefSchema } from "#contracts/flag/config.ts";
import { SegmentConfigRefSchema } from "#contracts/segment/config.ts";

/** The most places that one question can have. */
export const mostPlaces = 1000;

/** A flag in one environment. */
export const FlagPlaceSchema = Schema.Struct(
  Struct.pick(FlagConfigRefSchema.fields, ["environmentId", "flagId"])
);

/** A segment in one environment. */
export const SegmentPlaceSchema = Schema.Struct(
  Struct.pick(SegmentConfigRefSchema.fields, ["environmentId", "segmentId"])
);

/** A question which of these `places` a project has. */
export const ExistingQuestionSchema = Schema.Struct({
  places: Schema.Array(FlagPlaceSchema).check(Schema.isMaxLength(mostPlaces)),
  projectId: FlagConfigRefSchema.fields.projectId,
});

/** The same question about segments. */
export const ExistingSegmentsSchema = Schema.Struct({
  places: Schema.Array(SegmentPlaceSchema).check(
    Schema.isMaxLength(mostPlaces)
  ),
  projectId: SegmentConfigRefSchema.fields.projectId,
});
