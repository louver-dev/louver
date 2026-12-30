import { ManagementRpcs } from "@louver/rpc/management";
import * as Effect from "effect/Effect";
import * as UiRpc from "effect/ui/UiRpc";

import { LouverClient } from "#dashboard/api/services/louver-client.ts";
import { changeLayer } from "#dashboard/session/change-layer.ts";

import { staleSettings } from "./change-problem.ts";

/** Takes the role of a person in a project away, so that they cannot open it any more. */
export class RunRemoveMember extends UiRpc.CommandService<RunRemoveMember>()(
  "projects/RunRemoveMember",
  {
    client: LouverClient,
    group: ManagementRpcs,
    invalidates: staleSettings,
    runGroup: ["userId"],
    tag: "members.remove",
  }
) {
  static readonly live = changeLayer(this, {
    asDone: Effect.catchTag("MemberNotFound", () => Effect.void),
  });
}
