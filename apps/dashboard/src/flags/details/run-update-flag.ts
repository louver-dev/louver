import { ManagementRpcs } from "@louver/rpc/management";
import * as UiRpc from "effect/ui/UiRpc";

import { LouverClient } from "#dashboard/api/services/louver-client.ts";
import { staleFlags } from "#dashboard/projects/queries/flags/list-flags.ts";
import { changeLayer } from "#dashboard/session/change-layer.ts";

/** Changes what is the same about a flag in every environment, such as its name and its variants. */
export class RunUpdateFlag extends UiRpc.CommandService<RunUpdateFlag>()(
  "flags/RunUpdateFlag",
  {
    client: LouverClient,
    group: ManagementRpcs,
    invalidates: staleFlags,
    tag: "flags.update",
  }
) {
  static readonly live = changeLayer(this);
}
