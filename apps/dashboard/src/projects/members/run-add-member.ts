import { ManagementRpcs } from "@louver/rpc/management";
import * as UiRpc from "effect/ui/UiRpc";

import { LouverClient } from "#dashboard/api/services/louver-client.ts";
import { staleSettings } from "#dashboard/projects/changes/change-problem.ts";

/** Gives a person their first role in a project. Fails with `AlreadyMember` if they have one. */
export class RunAddMember extends UiRpc.CommandService<RunAddMember>()(
  "projects/RunAddMember",
  {
    client: LouverClient,
    group: ManagementRpcs,
    invalidates: staleSettings,
    runGroup: ["userId"],
    tag: "members.add",
  }
) {}
