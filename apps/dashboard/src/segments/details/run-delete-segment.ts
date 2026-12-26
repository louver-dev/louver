import { ManagementRpcs } from "@louver/rpc/management";
import * as UiRpc from "effect/ui/UiRpc";

import { LouverClient } from "../../api/services/louver-client.ts";
import { ListSegmentOverviews } from "../../projects/queries/list-segment-overviews.ts";
import { ListSegments } from "../../projects/queries/list-segments.ts";
import { changeLayer } from "../../session/change-layer.ts";

/** Deletes a segment that no flag uses. */
export class RunDeleteSegment extends UiRpc.CommandService<RunDeleteSegment>()(
  "segments/DeleteSegment",
  {
    client: LouverClient,
    group: ManagementRpcs,
    invalidates: () => [ListSegments, ListSegmentOverviews],
    runGroup: ["segmentId"],
    tag: "segments.delete",
  }
) {
  static readonly live = changeLayer(this);
}
