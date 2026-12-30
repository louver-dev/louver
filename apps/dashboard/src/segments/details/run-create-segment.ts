import { ManagementRpcs } from "@louver/rpc/management";
import * as UiRpc from "effect/ui/UiRpc";

import { LouverClient } from "#dashboard/api/services/louver-client.ts";
import { changeLayer } from "#dashboard/session/change-layer.ts";

/** Creates a segment that is empty in every environment. */
export class RunCreateSegment extends UiRpc.CommandService<RunCreateSegment>()(
  "segments/RunCreateSegment",
  {
    client: LouverClient,
    group: ManagementRpcs,
    tag: "segments.create",
  }
) {
  static readonly live = changeLayer(this);
}
