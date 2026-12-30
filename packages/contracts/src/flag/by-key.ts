import * as Schema from "effect/Schema";

import { FlagOverviewSchema } from "./overview.ts";

/** A flag that somebody asked for by its key. The `digest` names what is in it, and `version` the state of the project that it is from. */
export const FoundFlagSchema = Schema.TaggedStruct("Flag", {
  digest: Schema.String,
  flag: FlagOverviewSchema,
  version: Schema.String,
});

/** In this `version` of the project, no flag has the key. */
export const NoFlagSchema = Schema.TaggedStruct("NoFlag", {
  version: Schema.String,
});
