import * as Schema from "effect/Schema";

import { EnvironmentIdSchema } from "#contracts/id.ts";
import { KeyDeletedAtSchema } from "#contracts/ruleset/key-places.ts";
import { SegmentSchema } from "#contracts/ruleset/segment.ts";

import { SegmentRefSchema } from "./segment.ts";

export const SegmentConfigRefSchema = Schema.Struct({
  ...SegmentRefSchema.fields,
  environmentId: EnvironmentIdSchema,
});

export const CurrentSegmentConfigSchema = Schema.Struct({
  revision: Schema.Natural,
  config: SegmentSchema,
});

export const SegmentRevisionSchema = Schema.Struct({
  ...CurrentSegmentConfigSchema.fields,
  actorId: Schema.NullOr(Schema.String),
  createdAt: Schema.Date,
  keyDeletedAt: KeyDeletedAtSchema,
});
