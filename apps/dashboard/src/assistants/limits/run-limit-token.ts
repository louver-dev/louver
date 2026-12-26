import { UserRpcs } from "@louver/rpc/users";
import * as UiRpc from "effect/ui/UiRpc";

import { LouverClient } from "../../api/services/louver-client.ts";

/** Changes what an access token can do. */
export class RunLimitToken extends UiRpc.CommandService<RunLimitToken>()(
  "assistants/LimitToken",
  {
    client: LouverClient,
    group: UserRpcs,
    tag: "accessTokens.limit",
  }
) {}
