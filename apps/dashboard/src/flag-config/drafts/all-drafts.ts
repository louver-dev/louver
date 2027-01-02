import { FlagConfigRefSchema } from "@louver/contracts/flag/config";
import { SegmentConfigRefSchema } from "@louver/contracts/segment/config";
import * as Arr from "effect/Array";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";

import { TargetSchema } from "#dashboard/flag-config/targets/targets.ts";

import { DraftEntrySchema } from "./draft-entry.ts";

/** The drafts of every flag and every segment, by the project, the flag or the segment, and the environment. */
export const AllDraftsSchema = Schema.Struct({
  entries: Schema.Record(Schema.String, DraftEntrySchema),
  /** What the form for new exceptions or members had at the `start`, and has now, while it is open. */
  newTargets: Schema.Record(
    Schema.String,
    Schema.Struct({ now: TargetSchema, start: TargetSchema })
  ),
});

/** An environment of a flag or of a segment. */
export const DraftPlaceSchema = Schema.Union([
  FlagConfigRefSchema,
  SegmentConfigRefSchema,
]);

export type DraftPlace = typeof DraftPlaceSchema.Type;

/** The start of the name of every place with flags or segments of a project. */
export const shelfOf = (projectId: string, shelf: "flags" | "segments") =>
  `${projectId}/${shelf}/`;

/** The name of a place. */
export const keyOf = (place: DraftPlace) =>
  "flagId" in place
    ? `${shelfOf(place.projectId, "flags")}${place.flagId}/${place.environmentId}`
    : `${shelfOf(place.projectId, "segments")}${place.segmentId}/${place.environmentId}`;

/** Whether the place is in this project, flag, segment or environment. */
export const isAbout = (place: string, id: string) =>
  Arr.contains(Str.split(place, "/"), id);
