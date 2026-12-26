import { SegmentConfigRefSchema } from "@louver/contracts/segment/config";
import { ManagementRpcs } from "@louver/rpc/management";
import * as Schema from "effect/Schema";
import * as UiRpc from "effect/ui/UiRpc";

import { LouverClient } from "../../api/services/louver-client.ts";

/**
 * Who belongs to a segment in an environment. Pass the `revision` that `ListSegmentOverviews`
 * knows, so that a change of somebody else loads by itself.
 */
export class GetSegmentConfig extends UiRpc.QueryService<GetSegmentConfig>()(
  "segments/GetSegmentConfig",
  {
    args: { ...SegmentConfigRefSchema.fields, revision: Schema.Natural },
    client: LouverClient,
    group: ManagementRpcs,
    request: ({ environmentId, projectId, segmentId }) => ({
      payload: { environmentId, projectId, segmentId },
    }),
    staleTime: "1 minute",
    tag: "segments.getConfig",
  }
) {}
