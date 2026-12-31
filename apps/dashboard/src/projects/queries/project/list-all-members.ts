import { ManagementRpcs } from "@louver/rpc/management";
import * as UiRpc from "effect/ui/UiRpc";

import { LouverClient } from "#dashboard/api/services/louver-client.ts";

/** The members of all projects with their roles. Only owners can ask for it. */
export class ListAllMembers extends UiRpc.QueryService<ListAllMembers>()(
  "projects/ListAllMembers",
  {
    client: LouverClient,
    group: ManagementRpcs,
    staleTime: "1 minute",
    tag: "members.listAll",
  }
) {}
