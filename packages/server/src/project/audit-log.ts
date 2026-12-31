import { AuditEventSchema } from "@louver/contracts/audit/event";
import type { AuditRecordSchema } from "@louver/contracts/audit/event";
import type { AuditFilterSchema } from "@louver/contracts/audit/filter";
import type { ProjectId } from "@louver/contracts/id";
import type { Forbidden } from "@louver/contracts/project/access";
import type { ProjectNotFound } from "@louver/contracts/project/project";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";

import { newestEventsReader } from "#server/audit/newest-events.ts";

import { requireOwner, requireVisible } from "./access.ts";

const decodeEvent = Schema.decodeUnknownEffect(AuditEventSchema);

type AuditRecord = typeof AuditRecordSchema.Type;

type Page = typeof AuditFilterSchema.Type & {
  readonly before?: AuditRecord["id"];
  readonly from?: AuditRecord["id"];
};

/** Reads who changed what. The log is empty if the app does not record changes. */
export class AuditLog extends Context.Service<
  AuditLog,
  {
    /** Returns one page of the changes in a project, newest first. For the next page, pass the same filters and the `id` of the last record as `before`. To begin at one record, pass its `id` as `from`. If the log does not have it, or it does not match the filters, the page is empty. An owner can also read the changes of a deleted project. */
    readonly ofProject: (
      input: Page & { readonly projectId: ProjectId }
    ) => Effect.Effect<readonly AuditRecord[], ProjectNotFound>;
    /** Returns one page of all changes, also those of users and deleted projects. Only owners can read it. */
    readonly ofInstallation: (
      input: Page
    ) => Effect.Effect<readonly AuditRecord[], Forbidden>;
  }
>()("@louver/server/project/audit-log/AuditLog") {
  static readonly layer = Layer.effect(
    this,
    Effect.gen(function* () {
      const readNewest = yield* newestEventsReader;

      const readPage = Effect.fnUntraced(function* (
        page: Page & { readonly projectId?: ProjectId }
      ) {
        const { from } = page;
        const found = yield* readNewest(page);
        const rows = from === undefined || found[0]?.id === from ? found : [];

        return yield* Effect.forEach(
          rows,
          (row) =>
            Effect.map(decodeEvent(row.event), (event) => ({ ...row, event })),
          { concurrency: 1 }
        );
      }, Effect.orDie);

      return AuditLog.of({
        ofInstallation: Effect.fn("AuditLog.ofInstallation")((page) =>
          Effect.andThen(requireOwner, readPage(page))
        ),

        ofProject: Effect.fn("AuditLog.ofProject")((input) =>
          Effect.andThen(requireVisible(input.projectId), readPage(input))
        ),
      });
    })
  );
}
