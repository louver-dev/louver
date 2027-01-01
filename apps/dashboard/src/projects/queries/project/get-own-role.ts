import { ManagementRpcs } from "@louver/rpc/management";
import * as UiRpc from "effect/ui/UiRpc";

import { LouverClient } from "#dashboard/api/services/louver-client.ts";

/** The role of the signed-in user in a project. An owner who is no member has none. */
export class GetOwnRole extends UiRpc.QueryService<GetOwnRole>()(
  "projects/GetOwnRole",
  {
    client: LouverClient,
    group: ManagementRpcs,
    staleTime: "1 minute",
    tag: "members.ownRole",
  }
) {}
