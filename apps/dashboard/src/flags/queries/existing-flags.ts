import { FlagPlaceSchema } from "@louver/contracts/flag/list/existing";
import { ManagementRpcs } from "@louver/rpc/management";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as Query from "effect/ui/Query";
import * as UiRpc from "effect/ui/UiRpc";

import { LouverClient } from "#dashboard/api/services/louver-client.ts";

const { args, error } = UiRpc.schemas({
  group: ManagementRpcs,
  tag: "flags.existing",
});

/** Which of these `places` a project has in this `version` or a later one. */
export class ExistingFlags extends Query.Service<ExistingFlags>()(
  "flags/ExistingFlags",
  {
    error,
    args: { ...args.fields, version: Schema.String },
    idleTimeToLive: "10 seconds",
    staleTime: "Infinity",
    success: Schema.Array(FlagPlaceSchema),
  }
) {
  static readonly layer = this.toLayer(
    Effect.map(
      LouverClient,
      (client) =>
        ({ places, projectId }) =>
          UiRpc.wrap(client["flags.existing"]({ places, projectId }))
    )
  );
}
