import { ManagementRpcs } from "@louver/rpc/management";
import * as UiRpc from "effect/ui/UiRpc";

import { LouverClient } from "#dashboard/api/services/louver-client.ts";
import { GetSegmentConfig } from "#dashboard/projects/queries/segments/get-segment-config.ts";
import { staleSegments } from "#dashboard/projects/queries/segments/segments-by-key.ts";

import { saveLayer } from "./save-layer.ts";

/**
 * Saves who belongs to a segment in an environment. Like `RunSaveConfig`, it always ends with a result
 * or an error, and `GetSegmentConfig` then has the saved revision without a load.
 */
export class RunSaveSegment extends UiRpc.CommandService<RunSaveSegment>()(
  "segments/RunSaveSegment",
  {
    client: LouverClient,
    group: ManagementRpcs,
    invalidates: staleSegments,
    tag: "segments.saveConfig",
    writes: ({ revision }, { config, expectedRevision: _, ...place }) => [
      GetSegmentConfig.set({ ...place, revision }, { config, revision }),
    ],
  }
) {
  static readonly live = saveLayer(this);
}
