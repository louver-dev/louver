import { defaultEntryTimes } from "@louver/contracts/audit/entry-times";
import { ManagementRpcs } from "@louver/rpc/management";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import type * as Query from "effect/ui/Query";
import * as UiRpc from "effect/ui/UiRpc";

import { LouverClient } from "#dashboard/api/services/louver-client.ts";

/** How long the entries of the audit log stay, and how many entries are older right now with the times that the person picked. Only owners can load it. */
export class GetEntryTimes extends UiRpc.QueryService<GetEntryTimes>()(
  "audit-log/GetEntryTimes",
  {
    client: LouverClient,
    group: ManagementRpcs,
    staleTime: 0,
    tag: "auditLog.times",
  }
) {}

/** The saved times in an answer, or the ones that count at first while there is none. */
export const savedTimes = (answer: Query.Result<typeof GetEntryTimes>) =>
  AsyncResult.value(answer).pipe(
    Option.match({
      onNone: () => defaultEntryTimes,
      onSome: ({ saved }) => saved,
    })
  );
