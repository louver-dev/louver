import { EnvironmentSchema } from "@louver/contracts/project/environment";
import { ListedSegmentSchema } from "@louver/contracts/segment/listed";
import { OtherUserSchema } from "@louver/contracts/user/listed-user";
import { UserSchema } from "@louver/contracts/user/user";
import * as Schema from "effect/Schema";
import * as Struct from "effect/Struct";

import { RightsSchema } from "#dashboard/projects/can-edit.ts";
import { AppRoute } from "#dashboard/routes.ts";

/** What the page of a segment shows. */
export const SegmentPropsSchema = Schema.Struct({
  environment: EnvironmentSchema,
  environments: Schema.Array(EnvironmentSchema),
  now: Schema.Date,
  people: Schema.Array(OtherUserSchema),
  route: AppRoute.subset(["Segment"]),
  segment: ListedSegmentSchema,
  user: UserSchema,
});

/** What each part of that page needs. With the `rights` to `edit`, a person may change the segment in at least one environment. */
export const SegmentPartSchema = Schema.Struct({
  ...Struct.pick(SegmentPropsSchema.fields, [
    "environment",
    "route",
    "segment",
  ]),
  rights: RightsSchema,
});
