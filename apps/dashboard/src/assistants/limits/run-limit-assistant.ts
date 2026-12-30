import { UserRpcs } from "@louver/rpc/users";
import * as UiRpc from "effect/ui/UiRpc";

import { LouverClient } from "#dashboard/api/services/louver-client.ts";

/** Changes what an assistant can do. */
export class RunLimitAssistant extends UiRpc.CommandService<RunLimitAssistant>()(
  "assistants/RunLimitAssistant",
  {
    client: LouverClient,
    group: UserRpcs,
    tag: "assistants.limit",
  }
) {}
