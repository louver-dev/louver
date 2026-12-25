import { ManagementRpcs } from "@louver/rpc/management";
import * as UiRpc from "effect/ui/UiRpc";

import { LouverClient } from "../../api/services/louver-client.ts";
import { ListSegmentOverviews } from "../../projects/queries/list-segment-overviews.ts";
import { ListSegments } from "../../projects/queries/list-segments.ts";
import { changeLayer } from "../../session/change-layer.ts";

/** Changes the name and the description of a segment. */
export class RunUpdateSegment extends UiRpc.CommandService<RunUpdateSegment>()(
  "segments/UpdateSegment",
  {
    client: LouverClient,
    group: ManagementRpcs,
    invalidates: () => [ListSegments, ListSegmentOverviews],
    tag: "segments.update",
  }
) {
  static readonly live = changeLayer(this);
}
