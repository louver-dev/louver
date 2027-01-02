import { EnvironmentSchema } from "@louver/contracts/project/environment";
import { ListedSegmentSchema } from "@louver/contracts/segment/listed";
import { MentionedPeopleSchema } from "@louver/contracts/user/person-name";
import { UserSchema } from "@louver/contracts/user/user";
import * as Schema from "effect/Schema";

import { AppRoute } from "#dashboard/routes.ts";

/** What the page of a segment shows. */
export const SegmentPropsSchema = Schema.Struct({
  environment: EnvironmentSchema,
  environments: Schema.Array(EnvironmentSchema),
  now: Schema.Date,
  people: MentionedPeopleSchema,
  route: AppRoute.subset(["Segment"]),
  segment: ListedSegmentSchema,
  user: UserSchema,
});
