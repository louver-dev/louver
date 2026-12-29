import { ManagementRpcs } from "@louver/rpc/management";
import * as UiRpc from "effect/ui/UiRpc";

import { LouverClient } from "../../api/services/louver-client.ts";
import { staleSettings } from "./change-problem.ts";

/** Takes the role of a person in a project away, so that they cannot open it any more. */
export class RunRemoveMember extends UiRpc.CommandService<RunRemoveMember>()(
  "projects/RunRemoveMember",
  {
    client: LouverClient,
    group: ManagementRpcs,
    invalidates: staleSettings,
    runGroup: ["userId"],
    tag: "members.remove",
  }
) {}
