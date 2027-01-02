import * as Schema from "effect/Schema";

import { EnvironmentIdSchema } from "#contracts/id.ts";
import { FlagConfigSchema } from "#contracts/ruleset/flag.ts";
import { KeyDeletedAtSchema } from "#contracts/ruleset/key-places.ts";

import { FlagRefSchema } from "./flag.ts";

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
  keyDeletedAt: KeyDeletedAtSchema,
});

export class RevisionConflict extends Schema.TaggedError<
  RevisionConflict,
  { readonly brand: unique symbol }
>()("RevisionConflict", { currentRevision: Schema.Natural }) {}
