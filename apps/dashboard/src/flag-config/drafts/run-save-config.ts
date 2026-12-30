import { ManagementRpcs } from "@louver/rpc/management";
import * as UiRpc from "effect/ui/UiRpc";

import { LouverClient } from "../../api/services/louver-client.ts";
import { GetConfig } from "../../projects/queries/get-config.ts";
import { staleFlagLists } from "../../projects/queries/list-flags.ts";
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
    invalidates: staleFlagLists,
    tag: "flags.saveConfig",
    writes: ({ revision }, { config, expectedRevision: _, ...place }) => [
      GetConfig.set({ ...place, revision }, { config, revision }),
    ],
  }
) {
  static readonly live = saveLayer(this);
}
