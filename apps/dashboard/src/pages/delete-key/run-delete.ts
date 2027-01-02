import { ContextKeyRpcs } from "@louver/rpc/context-keys";
import * as UiRpc from "effect/ui/UiRpc";

import { LouverClient } from "#dashboard/api/services/louver-client.ts";
import { ListRevisions } from "#dashboard/flags/queries/list-revisions.ts";
import { GetConfig } from "#dashboard/projects/queries/flags/get-config.ts";
import { staleFlags } from "#dashboard/projects/queries/flags/list-flags.ts";
import { ListEntries } from "#dashboard/projects/queries/project/list-entries.ts";
import { GetSegmentConfig } from "#dashboard/projects/queries/segments/get-segment-config.ts";
import { GetSegmentConfigs } from "#dashboard/projects/queries/segments/get-segment-configs.ts";
import { SegmentsByKey } from "#dashboard/projects/queries/segments/segments-by-key.ts";
import { changeLayer } from "#dashboard/session/change-layer.ts";

/** Deletes a key from all flags and segments, also from what other pages of the dashboard have loaded. */
export class RunDelete extends UiRpc.CommandService<RunDelete>()(
  "contextKeys/RunDelete",
  {
    client: LouverClient,
    group: ContextKeyRpcs,
    invalidates: () => [
      GetConfig,
      GetSegmentConfig,
      GetSegmentConfigs,
      ListEntries,
      ListRevisions,
      SegmentsByKey,
      ...staleFlags(),
    ],
    tag: "contextKeys.delete",
  }
) {
  static readonly live = changeLayer(this);
}
