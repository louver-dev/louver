import { AuditEventSchema } from "@louver/contracts/audit-event";
import type { AuditRecordSchema } from "@louver/contracts/audit-event";
import type { ProjectId } from "@louver/contracts/id";
import type { Forbidden } from "@louver/contracts/project/access";
import type { ProjectNotFound } from "@louver/contracts/project/project";
import { Database } from "@louver/db/database";
import { and, desc, eq, lt } from "drizzle-orm";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";

import { requireOwner, requireVisible } from "./access.ts";

const pageSize = 50;

const decodeEvent = Schema.decodeUnknownEffect(AuditEventSchema);

type AuditRecord = typeof AuditRecordSchema.Type;

/** Reads who changed what. The log is empty if the app does not record changes. */
export class AuditLog extends Context.Service<
  AuditLog,
  {
    /** Returns one page of the changes in a project, newest first. For the next page, pass the `id` of the last record as `before`. An owner can also read the changes of a deleted project. */
    readonly ofProject: (input: {
      readonly before?: AuditRecord["id"];
      readonly projectId: ProjectId;
    }) => Effect.Effect<readonly AuditRecord[], ProjectNotFound>;
    /** Returns one page of all changes, also those of users and deleted projects. Only owners can read it. */
    readonly ofInstallation: (input: {
      readonly before?: AuditRecord["id"];
    }) => Effect.Effect<readonly AuditRecord[], Forbidden>;
  }
>()("@louver/server/project/audit-log/AuditLog") {
  static readonly layer = Layer.effect(
    this,
    Effect.gen(function* () {
      const { select, tables } = yield* Database;
      const { auditEvents } = tables;

      const readPage = Effect.fnUntraced(function* ({
        before,
        projectId,
      }: {
        readonly before?: AuditRecord["id"] | undefined;
        readonly projectId?: ProjectId;
      }) {
        const rows = yield* select({
          actorId: auditEvents.actorId,
          createdAt: auditEvents.createdAt,
          event: auditEvents.event,
          id: auditEvents.id,
        })
          .from(auditEvents)
          .where(
            and(
              projectId === undefined
                ? undefined
                : eq(auditEvents.projectId, projectId),
              before === undefined ? undefined : lt(auditEvents.id, before)
            )
          )
          .orderBy(desc(auditEvents.id))
          .limit(pageSize);

        return yield* Effect.forEach(
          rows,
          (row) =>
            Effect.map(decodeEvent(row.event), (event) => ({ ...row, event })),
          { concurrency: 1 }
        );
      }, Effect.orDie);

      return AuditLog.of({
        ofInstallation: Effect.fn("AuditLog.ofInstallation")(({ before }) =>
          Effect.andThen(requireOwner, readPage({ before }))
        ),

        ofProject: Effect.fn("AuditLog.ofProject")((input) =>
          Effect.andThen(requireVisible(input.projectId), readPage(input))
        ),
      });
    })
  );
}
