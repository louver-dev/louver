import { ManagementRpcs } from "@louver/rpc/management";
import * as UiRpc from "effect/ui/UiRpc";

import { LouverClient } from "#dashboard/api/services/louver-client.ts";
import { GetConfig } from "#dashboard/projects/queries/flags/get-config.ts";
import { staleFlags } from "#dashboard/projects/queries/flags/list-flags.ts";

import { saveLayer } from "./save-layer.ts";

/**
 * Saves the configuration of a flag in an environment. It always ends with a result or an error.
 * `GetConfig` then has the saved revision without a load, because the server stores a configuration
 * as it gets it.
 */
export class RunSaveConfig extends UiRpc.CommandService<RunSaveConfig>()(
  "flags/RunSaveConfig",
  {
    client: LouverClient,
    group: ManagementRpcs,
    invalidates: staleFlags,
    tag: "flags.saveConfig",
    writes: ({ revision }, { config, expectedRevision: _, ...place }) => [
      GetConfig.set({ ...place, revision }, { config, revision }),
    ],
  }
) {
  static readonly live = saveLayer(this);
}
