import * as Schema from "effect/Schema";
import * as Struct from "effect/Struct";

import { FlagConfigRefSchema } from "#contracts/flag/config.ts";

/** The most places that one question can have. */
export const mostPlaces = 1000;

/** A flag in one environment. */
export const FlagPlaceSchema = Schema.Struct(
  Struct.pick(FlagConfigRefSchema.fields, ["environmentId", "flagId"])
);

/** A question which of these `places` a project has. */
export const ExistingQuestionSchema = Schema.Struct({
  places: Schema.Array(FlagPlaceSchema).check(Schema.isMaxLength(mostPlaces)),
  projectId: FlagConfigRefSchema.fields.projectId,
});
