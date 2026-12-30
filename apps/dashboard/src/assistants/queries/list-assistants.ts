import { UserRpcs } from "@louver/rpc/users";
import * as UiRpc from "effect/ui/UiRpc";

import { LouverClient } from "#dashboard/api/services/louver-client.ts";

/** The assistants that act for the signed-in user, in the order in which they were connected. */
export class ListAssistants extends UiRpc.QueryService<ListAssistants>()(
  "assistants/ListAssistants",
  {
    client: LouverClient,
    group: UserRpcs,
    staleTime: "10 seconds",
    tag: "assistants.list",
  }
) {}
