import { FlagConfigRefSchema } from "@louver/contracts/flag/config";
import { ManagementRpcs } from "@louver/rpc/management";
import * as Schema from "effect/Schema";
import * as UiRpc from "effect/ui/UiRpc";

import { LouverClient } from "#dashboard/api/services/louver-client.ts";

/**
 * The configuration of a flag in an environment. Pass the `revision` that the flag has now, so
 * that a change of somebody else loads by itself.
 */
export class GetConfig extends UiRpc.QueryService<GetConfig>()(
  "flags/GetConfig",
  {
    args: { ...FlagConfigRefSchema.fields, revision: Schema.Natural },
    client: LouverClient,
    group: ManagementRpcs,
    request: ({ environmentId, flagId, projectId }) => ({
      payload: { environmentId, flagId, projectId },
    }),
    staleTime: "1 minute",
    tag: "flags.getConfig",
  }
) {}
