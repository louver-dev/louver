import { ManagementRpcs } from "@louver/rpc/management";
import * as UiRpc from "effect/ui/UiRpc";

import { LouverClient } from "../../api/services/louver-client.ts";
import { changeLayer } from "../../session/change-layer.ts";

/** Changes the name and the description of a segment. */
export class RunUpdateSegment extends UiRpc.CommandService<RunUpdateSegment>()(
  "segments/RunUpdateSegment",
  {
    client: LouverClient,
    group: ManagementRpcs,
    tag: "segments.update",
  }
) {
  static readonly live = changeLayer(this);
}
