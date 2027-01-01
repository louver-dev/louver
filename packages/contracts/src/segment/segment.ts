import * as Schema from "effect/Schema";

import {
  EnvironmentIdSchema,
  FlagIdSchema,
  ProjectIdSchema,
} from "#contracts/id.ts";
import { EntityKeySchema } from "#contracts/key.ts";
import { DescriptionSchema, NameSchema } from "#contracts/text/text.ts";

import { SegmentIdSchema } from "./id.ts";

export const SegmentRefSchema = Schema.Struct({
  projectId: ProjectIdSchema,
  segmentId: SegmentIdSchema,
});

const segmentDetails = {
  name: NameSchema,
  description: DescriptionSchema,
};

export const SegmentDetailsSchema = Schema.Struct(segmentDetails);

/** The `revision` counts the changes of the name and the description. */
export const ProjectSegmentSchema = Schema.Struct({
  id: SegmentIdSchema,
  projectId: ProjectIdSchema,
  key: EntityKeySchema,
  ...segmentDetails,
  createdAt: Schema.Date,
  revision: Schema.Natural,
});

export class SegmentNotFound extends Schema.TaggedError<
  SegmentNotFound,
  { readonly brand: unique symbol }
>()("SegmentNotFound", { segmentId: SegmentIdSchema }) {}

/** Flags still use the segment, so nobody can delete it. `total` says how often they use it, and `uses` has the first 100 uses. */
export class SegmentInUse extends Schema.TaggedError<
  SegmentInUse,
  { readonly brand: unique symbol }
>()("SegmentInUse", {
  total: Schema.Natural,
  uses: Schema.Array(
    Schema.Struct({ environmentId: EnvironmentIdSchema, flagId: FlagIdSchema })
  ),
}) {}
