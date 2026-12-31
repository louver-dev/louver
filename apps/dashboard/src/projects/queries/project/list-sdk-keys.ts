import { ManagementRpcs } from "@louver/rpc/management";
import * as UiRpc from "effect/ui/UiRpc";

import { LouverClient } from "#dashboard/api/services/louver-client.ts";

/** The SDK keys of an environment. Nobody can read their secrets again. */
export class ListSdkKeys extends UiRpc.QueryService<ListSdkKeys>()(
  "projects/ListSdkKeys",
  {
    client: LouverClient,
    group: ManagementRpcs,
    staleTime: "1 minute",
    tag: "sdkKeys.list",
  }
) {}
