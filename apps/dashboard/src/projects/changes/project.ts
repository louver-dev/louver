import { ManagementRpcs } from "@louver/rpc/management";
import * as Effect from "effect/Effect";
import * as UiRpc from "effect/ui/UiRpc";

import { LouverClient } from "#dashboard/api/services/louver-client.ts";
import { changeLayer } from "#dashboard/session/change-layer.ts";

import { staleSettings } from "./change-problem.ts";
import { leftProject } from "./leave-project.ts";

/** Deletes a project with everything in it. */
export class RunDeleteProject extends UiRpc.CommandService<RunDeleteProject>()(
  "projects/RunDeleteProject",
  {
    client: LouverClient,
    group: ManagementRpcs,
    invalidates: staleSettings,
    runGroup: ["projectId"],
    tag: "projects.delete",
  }
) {
  static readonly live = changeLayer(this, {
    asDone: Effect.catchTag("ProjectNotFound", () => Effect.void),
    event: leftProject,
  });
}
