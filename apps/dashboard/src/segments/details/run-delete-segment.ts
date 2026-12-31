import { ManagementRpcs } from "@louver/rpc/management";
import * as Effect from "effect/Effect";
import * as UiRpc from "effect/ui/UiRpc";

import { LouverClient } from "#dashboard/api/services/louver-client.ts";
import { GetSegment } from "#dashboard/projects/queries/segments/get-segment.ts";
import { ListSegments } from "#dashboard/projects/queries/segments/list-segments.ts";
import { changeLayer } from "#dashboard/session/change-layer.ts";

/** Deletes a segment that no flag uses. */
export class RunDeleteSegment extends UiRpc.CommandService<RunDeleteSegment>()(
  "segments/RunDeleteSegment",
  {
    client: LouverClient,
    group: ManagementRpcs,
    invalidates: () => [GetSegment, ListSegments],
    runGroup: ["segmentId"],
    tag: "segments.delete",
  }
) {
  static readonly live = changeLayer(this, {
    asDone: Effect.catchTag("SegmentNotFound", () => Effect.void),
  });
}
