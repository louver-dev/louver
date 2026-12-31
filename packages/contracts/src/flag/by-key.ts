import * as Schema from "effect/Schema";

import { MentionedPeopleSchema } from "#contracts/user/person-name.ts";

import { FlagOverviewSchema } from "./overview.ts";

/** A flag that somebody asked for by its key. `people` are its maintainer and the last person who changed it in each environment. The `digest` names all of that, and `version` the state of the project that it is from. */
export const FoundFlagSchema = Schema.TaggedStruct("Flag", {
  digest: Schema.String,
  flag: FlagOverviewSchema,
  people: MentionedPeopleSchema,
  version: Schema.String,
});

/** In this `version` of the project, no flag has the key. */
export const NoFlagSchema = Schema.TaggedStruct("NoFlag", {
  version: Schema.String,
});
