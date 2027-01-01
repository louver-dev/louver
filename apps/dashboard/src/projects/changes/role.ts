import { ManagementRpcs } from "@louver/rpc/management";
import * as Option from "effect/Option";
import * as UiRpc from "effect/ui/UiRpc";

import { LouverClient } from "#dashboard/api/services/louver-client.ts";
import { changeOne } from "#dashboard/domain/change-one.ts";
import { GetOwnRole } from "#dashboard/projects/queries/project/get-own-role.ts";
import { ListMembers } from "#dashboard/projects/queries/project/list-members.ts";

import { staleSettings } from "./change-problem.ts";

/** Gives a member another role. The list, and what the person can do if it is their own, change at once, and go back if the server refuses. */
export class RunSetRole extends UiRpc.CommandService<RunSetRole>()(
  "projects/RunSetRole",
  {
    client: LouverClient,
    group: ManagementRpcs,
    invalidates: staleSettings,
    mode: "queue",
    optimistic: ({ projectId, role, userId }) => [
      ListMembers.patchAll((page, { question }) =>
        question.projectId === projectId
          ? {
              ...page,
              rows: changeOne(page.rows, ({ id }) => id === userId, {
                role: Option.some(role),
              }),
            }
          : page
      ),
      GetOwnRole.patch({ projectId }, (own) =>
        own.userId === userId ? { ...own, role } : own
      ),
    ],
    runGroup: ["userId"],
    tag: "members.set",
  }
) {}
