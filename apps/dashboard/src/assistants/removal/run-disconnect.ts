import { UserRpcs } from "@louver/rpc/users";
import * as UiRpc from "effect/ui/UiRpc";

import { LouverClient } from "../../api/services/louver-client.ts";

/** Ends the access of an assistant. */
export class RunDisconnect extends UiRpc.CommandService<RunDisconnect>()(
  "assistants/RunDisconnect",
  {
    client: LouverClient,
    group: UserRpcs,
    tag: "assistants.disconnect",
  }
) {}
