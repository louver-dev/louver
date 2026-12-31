import { ManagementRpcs } from "@louver/rpc/management";
import * as UiRpc from "effect/ui/UiRpc";

import { LouverClient } from "#dashboard/api/services/louver-client.ts";
import { changeOne } from "#dashboard/domain/change-one.ts";
import { ListMembers } from "#dashboard/projects/queries/project/list-members.ts";

import { staleSettings } from "./change-problem.ts";

/** Gives a member another role. The list shows it at once, and shows the old role again if the server refuses. */
export class RunSetRole extends UiRpc.CommandService<RunSetRole>()(
  "projects/RunSetRole",
  {
    client: LouverClient,
    group: ManagementRpcs,
    invalidates: staleSettings,
    mode: "queue",
    optimistic: ({ projectId, role, userId }) => [
      ListMembers.patch({ projectId }, (members) =>
        changeOne(members, (member) => member.userId === userId, { role })
      ),
    ],
    runGroup: ["userId"],
    tag: "members.set",
  }
) {}
