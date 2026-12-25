import { ManagementRpcs } from "@louver/rpc/management";
import * as UiRpc from "effect/ui/UiRpc";

import { LouverClient } from "../../api/services/louver-client.ts";
import { changeLayer } from "../../session/change-layer.ts";

/** Saves the configuration of a flag in an environment. */
export class RunSaveConfig extends UiRpc.CommandService<RunSaveConfig>()(
  "flags/SaveConfig",
  { client: LouverClient, group: ManagementRpcs, tag: "flags.saveConfig" }
) {
  static readonly live = changeLayer(this);
}
