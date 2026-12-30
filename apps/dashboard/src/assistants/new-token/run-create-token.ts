import { UserRpcs } from "@louver/rpc/users";
import * as UiRpc from "effect/ui/UiRpc";

import { LouverClient } from "#dashboard/api/services/louver-client.ts";

/** Creates an access token and returns its secret, which nobody can read again later. */
export class RunCreateToken extends UiRpc.CommandService<RunCreateToken>()(
  "assistants/RunCreateToken",
  {
    client: LouverClient,
    group: UserRpcs,
    tag: "accessTokens.create",
  }
) {}
