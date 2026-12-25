import { FlagConfigRefSchema } from "@louver/contracts/flag/config";
import { SegmentConfigRefSchema } from "@louver/contracts/segment/config";
import * as Schema from "effect/Schema";

import { DraftEntrySchema } from "./draft-entry.ts";

/** The drafts of every flag and every segment, by the project, the flag or the segment, and the environment. */
export const AllDraftsSchema = Schema.Record(Schema.String, DraftEntrySchema);

/** An environment of a flag or of a segment. */
export const DraftPlaceSchema = Schema.Union([
  FlagConfigRefSchema,
  SegmentConfigRefSchema,
]);

export type DraftPlace = typeof DraftPlaceSchema.Type;
