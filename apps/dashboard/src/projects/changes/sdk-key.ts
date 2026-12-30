import { ManagementRpcs } from "@louver/rpc/management";
import * as Effect from "effect/Effect";
import * as UiRpc from "effect/ui/UiRpc";

import { LouverClient } from "#dashboard/api/services/louver-client.ts";
import { changeLayer } from "#dashboard/session/change-layer.ts";

import { staleSettings } from "./change-problem.ts";

/** Deletes an SDK key. Apps that use it get no flags any more. */
export class RunDeleteSdkKey extends UiRpc.CommandService<RunDeleteSdkKey>()(
  "projects/RunDeleteSdkKey",
  {
    client: LouverClient,
    group: ManagementRpcs,
    invalidates: staleSettings,
    runGroup: ["sdkKeyId"],
    tag: "sdkKeys.delete",
  }
) {
  static readonly live = changeLayer(this, {
    asDone: Effect.catchTag(
      ["EnvironmentNotFound", "SdkKeyNotFound"],
      () => Effect.void
    ),
  });
}
