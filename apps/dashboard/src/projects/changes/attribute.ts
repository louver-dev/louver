import { ManagementRpcs } from "@louver/rpc/management";
import * as UiRpc from "effect/ui/UiRpc";

import { LouverClient } from "#dashboard/api/services/louver-client.ts";

import { staleSettings } from "./change-problem.ts";

/** Deletes what Louver knows about an attribute. Rules that use it stay. */
export class RunDeleteAttribute extends UiRpc.CommandService<RunDeleteAttribute>()(
  "projects/RunDeleteAttribute",
  {
    client: LouverClient,
    group: ManagementRpcs,
    invalidates: staleSettings,
    runGroup: ["attribute", "kind"],
    tag: "attributes.delete",
  }
) {}
