import { ManagementRpcs } from "@louver/rpc/management";
import * as UiRpc from "effect/ui/UiRpc";

import { LouverClient } from "../../api/services/louver-client.ts";

/** Makes an SDK key. The answer has the whole key, which nobody can read again. */
export class RunCreateSdkKey extends UiRpc.CommandService<RunCreateSdkKey>()(
  "projects/CreateSdkKey",
  {
    client: LouverClient,
    group: ManagementRpcs,
    tag: "sdkKeys.create",
  }
) {}
