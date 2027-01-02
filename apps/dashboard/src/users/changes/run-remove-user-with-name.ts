import { UserRpcs } from "@louver/rpc/users";
import * as UiRpc from "effect/ui/UiRpc";

import { LouverClient } from "#dashboard/api/services/louver-client.ts";
import { changeLayer } from "#dashboard/session/change-layer.ts";
import { TabEvent } from "#dashboard/session/tab-events.ts";

/** Removes a user with everything that lets them in, and takes their name out of the audit log. */
export class RunRemoveUserWithName extends UiRpc.CommandService<RunRemoveUserWithName>()(
  "users/RunRemoveUserWithName",
  { client: LouverClient, group: UserRpcs, tag: "users.removeWithName" }
) {
  static readonly live = changeLayer(this, {
    event: ({ userId }) => TabEvent.RemovedName({ userId }),
  });
}
