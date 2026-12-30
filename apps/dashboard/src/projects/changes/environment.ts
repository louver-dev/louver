import { ManagementRpcs } from "@louver/rpc/management";
import * as Effect from "effect/Effect";
import * as UiRpc from "effect/ui/UiRpc";

import { LouverClient } from "#dashboard/api/services/louver-client.ts";
import { changeLayer } from "#dashboard/session/change-layer.ts";
import { TabEvent } from "#dashboard/session/tab-events.ts";

import { staleSettings } from "./change-problem.ts";

/** Deletes an environment with all rules that flags have there, and its SDK keys. */
export class RunDeleteEnvironment extends UiRpc.CommandService<RunDeleteEnvironment>()(
  "projects/RunDeleteEnvironment",
  {
    client: LouverClient,
    group: ManagementRpcs,
    invalidates: staleSettings,
    runGroup: ["environmentId"],
    tag: "environments.delete",
  }
) {
  static readonly live = changeLayer(this, {
    asDone: Effect.catchTag("EnvironmentNotFound", () => Effect.void),
    event: ({ environmentId }) => TabEvent.Deleted({ id: environmentId }),
  });
}
