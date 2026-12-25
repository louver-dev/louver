import { ManagementRpcs } from "@louver/rpc/management";
import * as UiRpc from "effect/ui/UiRpc";

import { LouverClient } from "../../api/services/louver-client.ts";

/** The environments of a project, the oldest first. */
export class ListEnvironments extends UiRpc.QueryService<ListEnvironments>()(
  "environments/ListEnvironments",
  {
    client: LouverClient,
    group: ManagementRpcs,
    staleTime: "1 minute",
    tag: "environments.list",
  }
) {}
