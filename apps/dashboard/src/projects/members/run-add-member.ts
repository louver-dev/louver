import { ManagementRpcs } from "@louver/rpc/management";
import * as UiRpc from "effect/ui/UiRpc";

import { LouverClient } from "../../api/services/louver-client.ts";

/** Gives a person their first role in a project. Fails with `AlreadyMember` if they have one. */
export class RunAddMember extends UiRpc.CommandService<RunAddMember>()(
  "projects/AddMember",
  {
    client: LouverClient,
    group: ManagementRpcs,
    runGroup: ["userId"],
    tag: "members.add",
  }
) {}
