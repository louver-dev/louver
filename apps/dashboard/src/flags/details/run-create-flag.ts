import { ManagementRpcs } from "@louver/rpc/management";
import * as UiRpc from "effect/ui/UiRpc";

import { LouverClient } from "#dashboard/api/services/louver-client.ts";
import { staleFlags } from "#dashboard/projects/queries/flags/list-flags.ts";
import { changeLayer } from "#dashboard/session/change-layer.ts";

/** Creates a flag in a project. */
export class RunCreateFlag extends UiRpc.CommandService<RunCreateFlag>()(
  "flags/RunCreateFlag",
  {
    client: LouverClient,
    group: ManagementRpcs,
    invalidates: staleFlags,
    tag: "flags.create",
  }
) {
  static readonly live = changeLayer(this);
}
