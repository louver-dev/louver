import { ManagementRpcs } from "@louver/rpc/management";
import * as UiRpc from "effect/ui/UiRpc";

import { LouverClient } from "../../api/services/louver-client.ts";
import { staleSettings } from "./change-problem.ts";

/** Deletes an SDK key. Apps that use it get no flags any more. */
export class RunDeleteSdkKey extends UiRpc.CommandService<RunDeleteSdkKey>()(
  "projects/RunDeleteSdkKey",
  {
    client: LouverClient,
    group: ManagementRpcs,
    invalidates: staleSettings,
    runGroup: ["sdkKeyId"],
    tag: "sdkKeys.delete",
  }
) {}
