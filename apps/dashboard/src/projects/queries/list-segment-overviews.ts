import { ManagementRpcs } from "@louver/rpc/management";
import * as UiRpc from "effect/ui/UiRpc";

import { LouverClient } from "../../api/services/louver-client.ts";

/**
 * The segments of a project with their size in each environment and the flags that use them. It is
 * old at once, because every change of a flag can change it. So it loads again on each visit.
 */
export class ListSegmentOverviews extends UiRpc.QueryService<ListSegmentOverviews>()(
  "segments/ListSegmentOverviews",
  {
    client: LouverClient,
    group: ManagementRpcs,
    staleTime: 0,
    tag: "segments.overview",
  }
) {}
