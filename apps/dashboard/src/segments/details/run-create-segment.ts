import { ManagementRpcs } from "@louver/rpc/management";
import * as UiRpc from "effect/ui/UiRpc";

import { LouverClient } from "../../api/services/louver-client.ts";
import { ListSegmentOverviews } from "../../projects/queries/list-segment-overviews.ts";
import { ListSegments } from "../../projects/queries/list-segments.ts";
import { changeLayer } from "../../session/change-layer.ts";

/** Creates a segment that is empty in every environment. */
export class RunCreateSegment extends UiRpc.CommandService<RunCreateSegment>()(
  "segments/CreateSegment",
  {
    client: LouverClient,
    group: ManagementRpcs,
    invalidates: () => [ListSegments, ListSegmentOverviews],
    tag: "segments.create",
  }
) {
  static readonly live = changeLayer(this);
}
