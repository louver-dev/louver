import { ManagementRpcs } from "@louver/rpc/management";
import * as UiRpc from "effect/ui/UiRpc";

import { LouverClient } from "../../api/services/louver-client.ts";
import { saveLayer } from "./save-layer.ts";

/** Saves the configuration of a flag in an environment. It always ends with a result or an error. */
export class RunSaveConfig extends UiRpc.CommandService<RunSaveConfig>()(
  "flags/RunSaveConfig",
  { client: LouverClient, group: ManagementRpcs, tag: "flags.saveConfig" }
) {
  static readonly live = saveLayer(this);
}
