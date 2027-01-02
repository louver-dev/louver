import { AuditRecordIdSchema } from "@louver/contracts/audit/event";
import {
  AuditFilterSchema,
  auditPageSize,
} from "@louver/contracts/audit/filter";
import { ProjectIdSchema } from "@louver/contracts/id";
import { ManagementRpcs } from "@louver/rpc/management";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Query from "effect/ui/Query";
import * as UiRpc from "effect/ui/UiRpc";

import { LouverClient } from "#dashboard/api/services/louver-client.ts";

const ofInstallation = UiRpc.schemas({
  group: ManagementRpcs,
  tag: "auditLog.ofInstallation",
});

const ofProject = UiRpc.schemas({
  group: ManagementRpcs,
  tag: "auditLog.ofProject",
});

/** The changes that fit the filters, the newest first, in a project or in the whole installation without a `projectId`. They begin at the entry `from`, if there is one. If the log does not have it, the list is empty. */
export class ListEntries extends Query.InfiniteService<ListEntries>()(
  "audit-log/ListEntries",
  {
    args: {
      ...AuditFilterSchema.fields,
      from: Schema.optional(AuditRecordIdSchema),
      projectId: Schema.optionalKey(ProjectIdSchema),
    },
    cursor: AuditRecordIdSchema,
    error: Schema.Union([ofInstallation.error, ofProject.error]),
    page: ofProject.success,
    items: (page) => page,
    key: ({ id }) => id,
    next: (page) =>
      Arr.last(page).pipe(
        Option.filter(() => page.length === auditPageSize),
        Option.map(({ id }) => id)
      ),
    staleTime: "5 seconds",
  }
) {
  static readonly layer = this.toLayer(
    Effect.map(
      LouverClient,
      (client) =>
        ({ from, projectId, ...filters }, cursor) => {
          const page = {
            ...filters,
            ...Option.match(cursor, {
              onNone: () => (from === undefined ? {} : { from }),
              onSome: (before) => ({ before }),
            }),
          };

          return projectId === undefined
            ? UiRpc.wrap(client["auditLog.ofInstallation"](page))
            : UiRpc.wrap(client["auditLog.ofProject"]({ ...page, projectId }));
        }
    )
  );
}
