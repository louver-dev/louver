import { UserRpcs } from "@louver/rpc/users";
import * as Effect from "effect/Effect";
import * as UiRpc from "effect/ui/UiRpc";

import { LouverClient } from "#dashboard/api/services/louver-client.ts";
import { changeLayer } from "#dashboard/session/change-layer.ts";

/** Deletes an access token. */
export class RunDeleteToken extends UiRpc.CommandService<RunDeleteToken>()(
  "assistants/RunDeleteToken",
  {
    client: LouverClient,
    group: UserRpcs,
    tag: "accessTokens.delete",
  }
) {
  static readonly live = changeLayer(this, {
    asDone: Effect.catchTag("AccessTokenNotFound", () => Effect.void),
  });
}
