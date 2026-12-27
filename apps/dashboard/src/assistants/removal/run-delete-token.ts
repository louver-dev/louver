import { UserRpcs } from "@louver/rpc/users";
import * as UiRpc from "effect/ui/UiRpc";

import { LouverClient } from "../../api/services/louver-client.ts";

/** Deletes an access token. */
export class RunDeleteToken extends UiRpc.CommandService<RunDeleteToken>()(
  "assistants/RunDeleteToken",
  {
    client: LouverClient,
    group: UserRpcs,
    tag: "accessTokens.delete",
  }
) {}
