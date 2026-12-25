import { ManagementRpcs } from "@louver/rpc/management";
import * as UiRpc from "effect/ui/UiRpc";

import { LouverClient } from "../../api/services/louver-client.ts";

/** The segments of a project with their names. */
export class ListSegments extends UiRpc.QueryService<ListSegments>()(
  "segments/ListSegments",
  {
    client: LouverClient,
    group: ManagementRpcs,
    staleTime: "1 minute",
    tag: "segments.list",
  }
) {}
