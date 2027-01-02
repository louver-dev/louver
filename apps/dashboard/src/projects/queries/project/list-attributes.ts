import { ManagementRpcs } from "@louver/rpc/management";
import * as UiRpc from "effect/ui/UiRpc";

import { LouverClient } from "#dashboard/api/services/louver-client.ts";

/** What the apps of a project say about the attributes of their users. `KeptCurrent` says when to load it again. */
export class ListAttributes extends UiRpc.QueryService<ListAttributes>()(
  "projects/ListAttributes",
  {
    client: LouverClient,
    group: ManagementRpcs,
    staleTime: "1 minute",
    tag: "attributes.list",
  }
) {}
