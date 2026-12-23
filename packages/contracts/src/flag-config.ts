import * as Schema from "effect/Schema";

import { EnvironmentIdSchema } from "#contracts/id.ts";
import { FlagConfigSchema } from "#contracts/model/flag.ts";
import { FlagRefSchema } from "#contracts/project-flag.ts";

export const FlagConfigRefSchema = Schema.Struct({
  ...FlagRefSchema.fields,
  environmentId: EnvironmentIdSchema,
});

export const CurrentConfigSchema = Schema.Struct({
  revision: Schema.Natural,
  config: FlagConfigSchema,
});

export const FlagRevisionSchema = Schema.Struct({
  ...CurrentConfigSchema.fields,
  actorId: Schema.NullOr(Schema.String),
  createdAt: Schema.Date,
});

export class RevisionConflict extends Schema.TaggedError<
  RevisionConflict,
  { readonly brand: unique symbol }
>()("RevisionConflict", { currentRevision: Schema.Natural }) {}
