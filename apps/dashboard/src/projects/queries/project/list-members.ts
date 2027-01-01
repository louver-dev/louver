import { ManagementRpcs } from "@louver/rpc/management";
import * as UiRpc from "effect/ui/UiRpc";

import { LouverClient } from "#dashboard/api/services/louver-client.ts";

/** The members of a project with their roles. Owners have no role, because they can do everything. */
export class ListMembers extends UiRpc.QueryService<ListMembers>()(
  "projects/ListMembers",
  {
    client: LouverClient,
    group: ManagementRpcs,
    staleTime: "1 minute",
    tag: "members.list",
  }
) {}
