import { NoSegmentSchema } from "@louver/contracts/segment/by-key";
import { ManagementRpcs } from "@louver/rpc/management";
import * as UiRpc from "effect/ui/UiRpc";

import { unasked } from "#dashboard/api/known-items.ts";
import { LouverClient } from "#dashboard/api/services/louver-client.ts";
import { GetSegment } from "#dashboard/projects/queries/segments/get-segment.ts";
import { ListSegments } from "#dashboard/projects/queries/segments/list-segments.ts";
import { WatchSegments } from "#dashboard/projects/queries/segments/watch-segments.ts";
import { changeLayer } from "#dashboard/session/change-layer.ts";

/** Creates a segment that is empty in every environment. Its page then loads, and does not show one that had the key before. */
export class RunCreateSegment extends UiRpc.CommandService<RunCreateSegment>()(
  "segments/RunCreateSegment",
  {
    client: LouverClient,
    group: ManagementRpcs,
    invalidates: () => [GetSegment, ListSegments, WatchSegments],
    tag: "segments.create",
    writes: (_, { key, projectId }) => [
      GetSegment.set(
        { key, projectId },
        NoSegmentSchema.make({ version: unasked })
      ),
    ],
  }
) {
  static readonly live = changeLayer(this);
}
