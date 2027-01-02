import { ManagementRpcs } from "@louver/rpc/management";
import * as UiRpc from "effect/ui/UiRpc";

import { LouverClient } from "#dashboard/api/services/louver-client.ts";
import { ListEntries } from "#dashboard/projects/queries/project/list-entries.ts";
import { changeLayer } from "#dashboard/session/change-layer.ts";

import { GetEntryTimes } from "./get-entry-times.ts";

/** Changes how long the entries of the audit log stay. */
export class RunSetTimes extends UiRpc.CommandService<RunSetTimes>()(
  "audit-log/RunSetTimes",
  {
    client: LouverClient,
    group: ManagementRpcs,
    invalidates: () => [GetEntryTimes, ListEntries],
    tag: "auditLog.setTimes",
  }
) {
  static readonly live = changeLayer(this);
}
