import { ManagementRpcs } from "@louver/rpc/management";
import * as UiRpc from "effect/ui/UiRpc";

import { LouverClient } from "#dashboard/api/services/louver-client.ts";
import { ListEntries } from "#dashboard/projects/audit-log/list-entries.ts";
import { staleProjects } from "#dashboard/projects/queries/projects/stale-projects.ts";

/** Creates a project with its first environments. */
export class RunCreateProject extends UiRpc.CommandService<RunCreateProject>()(
  "projects/RunCreateProject",
  {
    client: LouverClient,
    group: ManagementRpcs,
    invalidates: () => [ListEntries, ...staleProjects()],
    tag: "projects.create",
  }
) {}
