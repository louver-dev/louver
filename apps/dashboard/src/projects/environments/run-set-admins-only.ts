import { ManagementRpcs } from "@louver/rpc/management";
import * as UiRpc from "effect/ui/UiRpc";

import { LouverClient } from "#dashboard/api/services/louver-client.ts";
import { changeOne } from "#dashboard/domain/change-one.ts";
import { staleSettings } from "#dashboard/projects/changes/change-problem.ts";
import { ListEnvironments } from "#dashboard/projects/queries/project/list-environments.ts";

/** Says whether only admins change flags in an environment. The list shows it at once, and shows the old value again if the server refuses. */
export class RunSetAdminsOnly extends UiRpc.CommandService<RunSetAdminsOnly>()(
  "environments/RunSetAdminsOnly",
  {
    client: LouverClient,
    group: ManagementRpcs,
    invalidates: staleSettings,
    optimistic: ({ adminsOnly, environmentId, projectId }) => [
      ListEnvironments.patch({ projectId }, (environments) =>
        changeOne(environments, ({ id }) => id === environmentId, {
          adminsOnly,
        })
      ),
    ],
    runGroup: ["environmentId"],
    tag: "environments.setAdminsOnly",
  }
) {}
