import { ManagementRpcs } from "@louver/rpc/management";
import * as UiRpc from "effect/ui/UiRpc";

import { LouverClient } from "#dashboard/api/services/louver-client.ts";
import { GetSegment } from "#dashboard/projects/queries/segments/get-segment.ts";
import { ListSegments } from "#dashboard/projects/queries/segments/list-segments.ts";
import { changeLayer } from "#dashboard/session/change-layer.ts";

/** Changes the name and the description of a segment. */
export class RunUpdateSegment extends UiRpc.CommandService<RunUpdateSegment>()(
  "segments/RunUpdateSegment",
  {
    client: LouverClient,
    group: ManagementRpcs,
    invalidates: () => [GetSegment, ListSegments],
    tag: "segments.update",
  }
) {
  static readonly live = changeLayer(this);
}
