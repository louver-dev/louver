import { AuditEventSchema } from "@louver/contracts/audit-event";
import type { AuditRecordSchema } from "@louver/contracts/audit-event";
import { auditPageSize } from "@louver/contracts/audit-filter";
import type { AuditFilterSchema } from "@louver/contracts/audit-filter";
import type { ProjectId } from "@louver/contracts/id";
import type { Forbidden } from "@louver/contracts/project/access";
import type { ProjectNotFound } from "@louver/contracts/project/project";
import { Database } from "@louver/db/database";
import type { AnyColumn } from "drizzle-orm";
import { and, desc, gte, inArray, lt, lte, sql } from "drizzle-orm";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";

import { requireOwner, requireVisible } from "./access.ts";

const decodeEvent = Schema.decodeUnknownEffect(AuditEventSchema);

type AuditRecord = typeof AuditRecordSchema.Type;

type Page = typeof AuditFilterSchema.Type & {
  readonly before?: AuditRecord["id"];
};

const isOneOf = (column: AnyColumn, values: readonly string[] = []) =>
  values.length === 0 ? undefined : inArray(column, values);

/** Reads who changed what. The log is empty if the app does not record changes. */
export class AuditLog extends Context.Service<
  AuditLog,
  {
    /** Returns one page of the changes in a project, newest first. For the next page, pass the same filters and the `id` of the last record as `before`. An owner can also read the changes of a deleted project. */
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
      const { select, tables } = yield* Database;
      const { auditEvents } = tables;

      const ofAll = (before?: AuditRecord["id"]) => ({
        order: [desc(auditEvents.id)],
        where: before === undefined ? undefined : lt(auditEvents.id, before),
      });

      const ofOneProject = (
        projectId: ProjectId,
        before?: AuditRecord["id"]
      ) => ({
        order: [desc(auditEvents.projectId), desc(auditEvents.id)],
        where: and(
          gte(auditEvents.projectId, projectId),
          before === undefined
            ? lte(auditEvents.projectId, projectId)
            : sql`(${auditEvents.projectId}, ${auditEvents.id}) < (${projectId}, ${before})`
        ),
      });

      const readPage = Effect.fnUntraced(function* ({
        actorIds,
        before,
        environmentIds,
        projectId,
        subjects,
      }: Page & { readonly projectId?: ProjectId }) {
        const { order, where } =
          projectId === undefined
            ? ofAll(before)
            : ofOneProject(projectId, before);

        const rows = yield* select({
          actorId: auditEvents.actorId,
          createdAt: auditEvents.createdAt,
          event: auditEvents.event,
          id: auditEvents.id,
        })
          .from(auditEvents)
          .where(
            and(
              where,
              isOneOf(auditEvents.actorId, actorIds),
              isOneOf(auditEvents.environmentId, environmentIds),
              isOneOf(auditEvents.subject, subjects)
            )
          )
          .orderBy(...order)
          .limit(auditPageSize);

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
