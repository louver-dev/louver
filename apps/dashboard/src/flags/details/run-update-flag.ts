import { ManagementRpcs } from "@louver/rpc/management";
import * as UiRpc from "effect/ui/UiRpc";

import { LouverClient } from "../../api/services/louver-client.ts";
import { staleFlagLists } from "../../projects/queries/list-flags.ts";
import { changeLayer } from "../../session/change-layer.ts";

/** Changes what is the same about a flag in every environment, such as its name and its variants. */
export class RunUpdateFlag extends UiRpc.CommandService<RunUpdateFlag>()(
  "flags/RunUpdateFlag",
  {
    client: LouverClient,
    group: ManagementRpcs,
    invalidates: staleFlagLists,
    tag: "flags.update",
  }
) {
  static readonly live = changeLayer(this);
}
