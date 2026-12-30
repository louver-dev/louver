import { UserRpcs } from "@louver/rpc/users";
import * as UiRpc from "effect/ui/UiRpc";

import { LouverClient } from "#dashboard/api/services/louver-client.ts";

/** Changes what an access token can do. */
export class RunLimitToken extends UiRpc.CommandService<RunLimitToken>()(
  "assistants/RunLimitToken",
  {
    client: LouverClient,
    group: UserRpcs,
    tag: "accessTokens.limit",
  }
) {}
