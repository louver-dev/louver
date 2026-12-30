import { ManagementRpcs } from "@louver/rpc/management";
import * as UiRpc from "effect/ui/UiRpc";

import { LouverClient } from "#dashboard/api/services/louver-client.ts";
import { changeLayer } from "#dashboard/session/change-layer.ts";

/** Loads the newest configuration of a flag in an environment once, for a person who asks for it. Only the last request counts. */
export class RunLoadConfig extends UiRpc.CommandService<RunLoadConfig>()(
  "flags/RunLoadConfig",
  {
    client: LouverClient,
    group: ManagementRpcs,
    mode: "switch",
    tag: "flags.getConfig",
  }
) {
  static readonly live = changeLayer(this, { isRead: true });
}
