import { UserRpcs } from "@louver/rpc/users";
import * as Effect from "effect/Effect";
import * as UiRpc from "effect/ui/UiRpc";

import { LouverClient } from "#dashboard/api/services/louver-client.ts";
import { changeLayer } from "#dashboard/session/change-layer.ts";

/** Ends the access of an assistant. */
export class RunDisconnect extends UiRpc.CommandService<RunDisconnect>()(
  "assistants/RunDisconnect",
  {
    client: LouverClient,
    group: UserRpcs,
    tag: "assistants.disconnect",
  }
) {
  static readonly live = changeLayer(this, {
    asDone: Effect.catchTag("AssistantNotFound", () => Effect.void),
  });
}
