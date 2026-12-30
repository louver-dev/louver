import { FlagOverviewSchema } from "@louver/contracts/flag/overview";
import { EnvironmentSchema } from "@louver/contracts/project/environment";
import { SegmentOverviewSchema } from "@louver/contracts/segment/overview";
import { OtherUserSchema } from "@louver/contracts/user/listed-user";
import { UserSchema } from "@louver/contracts/user/user";
import * as Schema from "effect/Schema";

import { RightsSchema } from "#dashboard/projects/can-edit.ts";
import { AppRoute } from "#dashboard/routes.ts";
import { KnownUsesSchema } from "#dashboard/segments/uses/known-uses.ts";

/** What the page of a segment shows. With the `rights` to `edit`, a person may change it in at least one environment. */
export const SegmentPropsSchema = Schema.Struct({
  environment: EnvironmentSchema,
  environments: Schema.Array(EnvironmentSchema),
  flags: Schema.Array(FlagOverviewSchema),
  knownUses: KnownUsesSchema,
  now: Schema.Date,
  people: Schema.Array(OtherUserSchema),
  rights: RightsSchema,
  route: AppRoute.subset(["Segment"]),
  segment: SegmentOverviewSchema,
  user: UserSchema,
});
