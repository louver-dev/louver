import { ManagementRpcs } from "@louver/rpc/management";
import * as UiRpc from "effect/ui/UiRpc";

import { LouverClient } from "#dashboard/api/services/louver-client.ts";

/** The projects that the signed-in user can see, the oldest first. */
export class ListProjects extends UiRpc.QueryService<ListProjects>()(
  "projects/ListProjects",
  {
    client: LouverClient,
    group: ManagementRpcs,
    staleTime: "1 minute",
    tag: "projects.list",
  }
) {}
