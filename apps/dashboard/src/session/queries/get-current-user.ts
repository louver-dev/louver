import { UserRpcs } from "@louver/rpc/users";
import * as UiRpc from "effect/ui/UiRpc";

import { LouverClient } from "#dashboard/api/services/louver-client.ts";

/** The signed-in user. It fails with `Unauthorized` when the session is over. */
export class GetCurrentUser extends UiRpc.QueryService<GetCurrentUser>()(
  "session/GetCurrentUser",
  {
    client: LouverClient,
    group: UserRpcs,
    staleTime: "1 minute",
    tag: "users.current",
  }
) {}
