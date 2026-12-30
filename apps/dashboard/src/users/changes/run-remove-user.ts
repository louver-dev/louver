import { UserRpcs } from "@louver/rpc/users";
import * as Effect from "effect/Effect";
import * as UiRpc from "effect/ui/UiRpc";

import { LouverClient } from "#dashboard/api/services/louver-client.ts";
import { changeLayer } from "#dashboard/session/change-layer.ts";

/** Removes a user with everything that lets them in. */
export class RunRemoveUser extends UiRpc.CommandService<RunRemoveUser>()(
  "users/RunRemoveUser",
  { client: LouverClient, group: UserRpcs, tag: "users.remove" }
) {
  static readonly live = changeLayer(this, {
    asDone: Effect.catchTag("UserNotFound", () => Effect.void),
  });
}
