import { ManagementRpcs } from "@louver/rpc/management";
import * as Effect from "effect/Effect";
import * as UiRpc from "effect/ui/UiRpc";

import { LouverClient } from "#dashboard/api/services/louver-client.ts";
import { changeLayer } from "#dashboard/session/change-layer.ts";

import { staleSettings } from "./change-problem.ts";
import { leftProject } from "./leave-project.ts";

/** Takes the role of the signed-in user in a project away, so that they cannot open it any more. */
export class RunGiveUpRole extends UiRpc.CommandService<RunGiveUpRole>()(
  "projects/RunGiveUpRole",
  {
    client: LouverClient,
    group: ManagementRpcs,
    invalidates: staleSettings,
    runGroup: ["projectId"],
    tag: "members.remove",
  }
) {
  static readonly live = changeLayer(this, {
    asDone: Effect.catchTag(
      ["MemberNotFound", "ProjectNotFound"],
      () => Effect.void
    ),
    event: leftProject,
  });
}
