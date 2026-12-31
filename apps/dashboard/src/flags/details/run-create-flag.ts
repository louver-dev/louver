import { NoFlagSchema } from "@louver/contracts/flag/by-key";
import { ManagementRpcs } from "@louver/rpc/management";
import * as UiRpc from "effect/ui/UiRpc";

import { unasked } from "#dashboard/api/known-items.ts";
import { LouverClient } from "#dashboard/api/services/louver-client.ts";
import { GetFlag } from "#dashboard/projects/queries/flags/get-flag.ts";
import { staleFlags } from "#dashboard/projects/queries/flags/list-flags.ts";
import { changeLayer } from "#dashboard/session/change-layer.ts";

/** Creates a flag in a project. Its page then loads, and does not show one that had the key before. */
export class RunCreateFlag extends UiRpc.CommandService<RunCreateFlag>()(
  "flags/RunCreateFlag",
  {
    client: LouverClient,
    group: ManagementRpcs,
    invalidates: staleFlags,
    tag: "flags.create",
    writes: (_, { key, projectId }) => [
      GetFlag.set({ key, projectId }, NoFlagSchema.make({ version: unasked })),
    ],
  }
) {
  static readonly live = changeLayer(this);
}
