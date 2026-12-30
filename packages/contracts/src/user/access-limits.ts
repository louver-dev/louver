import * as Schema from "effect/Schema";

import { ProjectIdSchema } from "#contracts/id.ts";

/** What an assistant or an access token can do at most. It never gets more rights than its user. */
export const AccessLimitsSchema = Schema.Struct({
  /** The projects that it can use. `"all"` stands for all projects of the user, also for later ones. */
  projects: Schema.Union([
    Schema.Literal("all"),
    Schema.Array(ProjectIdSchema).check(Schema.isMinLength(1)),
  ]),
  /** Whether it can only read. */
  readOnly: Schema.Boolean,
});

export type AccessLimits = typeof AccessLimitsSchema.Type;

/** All rights of the user. */
export const noLimits: AccessLimits = { projects: "all", readOnly: false };
