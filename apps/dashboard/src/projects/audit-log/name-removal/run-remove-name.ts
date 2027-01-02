import { UserRpcs } from "@louver/rpc/users";
import * as UiRpc from "effect/ui/UiRpc";

import { LouverClient } from "#dashboard/api/services/louver-client.ts";
import { staleNames } from "#dashboard/projects/queries/project/stale-names.ts";
import { changeLayer } from "#dashboard/session/change-layer.ts";
import { TabEvent } from "#dashboard/session/tab-events.ts";

/** Takes the name of a removed user out of the audit log. Another owner can have removed them, so everything that shows people loads again too. */
export class RunRemoveName extends UiRpc.CommandService<RunRemoveName>()(
  "audit-log/RunRemoveName",
  {
    client: LouverClient,
    group: UserRpcs,
    invalidates: staleNames,
    tag: "users.removeName",
  }
) {
  static readonly live = changeLayer(this, {
    event: ({ userId }) => TabEvent.RemovedName({ userId }),
  });
}
