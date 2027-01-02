import { FlagOverviewSchema } from "@louver/contracts/flag/overview";
import { EnvironmentSchema } from "@louver/contracts/project/environment";
import { MentionedPeopleSchema } from "@louver/contracts/user/person-name";
import { UserSchema } from "@louver/contracts/user/user";
import * as Schema from "effect/Schema";

import { AppRoute } from "#dashboard/routes.ts";

/** What the page of a flag shows. `people` are the ones that the flag mentions. */
export const FlagPropsSchema = Schema.Struct({
  environment: EnvironmentSchema,
  environments: Schema.Array(EnvironmentSchema),
  flag: FlagOverviewSchema,
  now: Schema.Date,
  people: MentionedPeopleSchema,
  route: AppRoute.subset(["Flag"]),
  user: UserSchema,
});
