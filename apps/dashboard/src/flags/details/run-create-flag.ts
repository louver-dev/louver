import { ManagementRpcs } from "@louver/rpc/management";
import * as UiRpc from "effect/ui/UiRpc";

import { LouverClient } from "../../api/services/louver-client.ts";
import { staleFlagLists } from "../../projects/queries/list-flags.ts";
import { changeLayer } from "../../session/change-layer.ts";

/** Creates a flag in a project. */
export class RunCreateFlag extends UiRpc.CommandService<RunCreateFlag>()(
  "flags/RunCreateFlag",
  {
    client: LouverClient,
    group: ManagementRpcs,
    invalidates: staleFlagLists,
    tag: "flags.create",
  }
) {
  static readonly live = changeLayer(this);
}
