import { ManagementRpcs } from "@louver/rpc/management";
import * as UiRpc from "effect/ui/UiRpc";

import { LouverClient } from "../../api/services/louver-client.ts";

/** Deletes a project with everything in it. */
export class RunDeleteProject extends UiRpc.CommandService<RunDeleteProject>()(
  "projects/DeleteProject",
  {
    client: LouverClient,
    group: ManagementRpcs,
    runGroup: ["projectId"],
    tag: "projects.delete",
  }
) {}
