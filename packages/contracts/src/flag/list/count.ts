import * as Schema from "effect/Schema";

/** How many flags a project has in this `version`. */
export const FlagCountSchema = Schema.Struct({
  total: Schema.Natural,
  version: Schema.String,
});
