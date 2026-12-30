import { ManagementRpcs } from "@louver/rpc/management";
import * as UiRpc from "effect/ui/UiRpc";

import { LouverClient } from "#dashboard/api/services/louver-client.ts";

/** How many flags a project has. `KeptCurrent` says when to load it again. */
export class CountFlags extends UiRpc.QueryService<CountFlags>()(
  "flags/CountFlags",
  {
    client: LouverClient,
    group: ManagementRpcs,
    staleTime: 0,
    tag: "flags.count",
  }
) {}
