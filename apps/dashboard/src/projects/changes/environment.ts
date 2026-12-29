import { ManagementRpcs } from "@louver/rpc/management";
import * as UiRpc from "effect/ui/UiRpc";

import { LouverClient } from "../../api/services/louver-client.ts";
import { staleSettings } from "./change-problem.ts";

/** Deletes an environment with all rules that flags have there, and its SDK keys. */
export class RunDeleteEnvironment extends UiRpc.CommandService<RunDeleteEnvironment>()(
  "projects/RunDeleteEnvironment",
  {
    client: LouverClient,
    group: ManagementRpcs,
    invalidates: staleSettings,
    runGroup: ["environmentId"],
    tag: "environments.delete",
  }
) {}
