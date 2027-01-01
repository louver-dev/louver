import { UserRpcs } from "@louver/rpc/users";
import * as UiRpc from "effect/ui/UiRpc";

import { LouverClient } from "#dashboard/api/services/louver-client.ts";

/** The access tokens of the signed-in user without their secrets, the oldest first and with the expired ones. */
export class ListAccessTokens extends UiRpc.QueryService<ListAccessTokens>()(
  "assistants/ListAccessTokens",
  {
    client: LouverClient,
    group: UserRpcs,
    staleTime: "10 seconds",
    tag: "accessTokens.list",
  }
) {}
