import { ManagementRpcs } from "@louver/rpc/management";
import * as UiRpc from "effect/ui/UiRpc";

import { LouverClient } from "../../api/services/louver-client.ts";
import { staleSettings } from "./change-problem.ts";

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
) {}
