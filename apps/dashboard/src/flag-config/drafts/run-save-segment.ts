import { ManagementRpcs } from "@louver/rpc/management";
import * as UiRpc from "effect/ui/UiRpc";

import { LouverClient } from "../../api/services/louver-client.ts";
import { saveLayer } from "./save-layer.ts";

/** Saves who belongs to a segment in an environment. Like `RunSaveConfig`, it always ends with a result or an error. */
export class RunSaveSegment extends UiRpc.CommandService<RunSaveSegment>()(
  "segments/RunSaveSegment",
  { client: LouverClient, group: ManagementRpcs, tag: "segments.saveConfig" }
) {
  static readonly live = saveLayer(this);
}
