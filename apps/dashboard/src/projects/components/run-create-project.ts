import { ManagementRpcs } from "@louver/rpc/management";
import * as UiRpc from "effect/ui/UiRpc";

import { LouverClient } from "#dashboard/api/services/louver-client.ts";
import { ListProjects } from "#dashboard/projects/queries/project/list-projects.ts";

/** Creates a project with its first environments. */
export class RunCreateProject extends UiRpc.CommandService<RunCreateProject>()(
  "projects/RunCreateProject",
  {
    client: LouverClient,
    group: ManagementRpcs,
    invalidates: () => [ListProjects],
    tag: "projects.create",
  }
) {}
