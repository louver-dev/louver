import { ManagementRpcs } from "@louver/rpc/management";
import * as UiRpc from "effect/ui/UiRpc";

import { LouverClient } from "../../api/services/louver-client.ts";
import { ListSdkKeys } from "./list-sdk-keys.ts";

/** Makes an SDK key. The answer has the whole key, which nobody can read again. */
export class RunCreateSdkKey extends UiRpc.CommandService<RunCreateSdkKey>()(
  "projects/CreateSdkKey",
  {
    client: LouverClient,
    group: ManagementRpcs,
    invalidates: ({ environmentId, projectId }) => [
      ListSdkKeys.entry({ environmentId, projectId }),
    ],
    tag: "sdkKeys.create",
  }
) {}
