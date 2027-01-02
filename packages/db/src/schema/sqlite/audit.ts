import { EntryTimesSchema } from "@louver/contracts/audit/entry-times";
import type {
  AuditRecordIdSchema,
  AuditSubject,
} from "@louver/contracts/audit/event";
import type { EnvironmentId, ProjectId } from "@louver/contracts/id";
import { index, snakeCase, text } from "drizzle-orm/sqlite-core";
import * as Schema from "effect/Schema";

import { createdAt, id, json } from "./columns.ts";

export const auditEvents = snakeCase.table(
  "louver_audit_log",
  {
    id: id<typeof AuditRecordIdSchema.Type>(),
    createdAt: createdAt(),
    actorId: text(),
    actorName: text(),
    projectId: text().$type<ProjectId>(),
    environmentId: text().$type<EnvironmentId>(),
    subject: text().$type<AuditSubject>().notNull(),
    event: json(Schema.Record(Schema.String, Schema.Json)),
  },
  (table) => [
    index("louver_audit_log_project_idx").on(table.projectId, table.id),
    index("louver_audit_log_project_actor_idx").on(
      table.projectId,
      table.actorId,
      table.id
    ),
    index("louver_audit_log_project_subject_idx").on(
      table.projectId,
      table.subject,
      table.id
    ),
    index("louver_audit_log_environment_idx").on(table.environmentId, table.id),
    index("louver_audit_log_actor_idx").on(table.actorId, table.id),
    index("louver_audit_log_subject_idx").on(table.subject, table.id),
  ]
);

/** How long the entries of the audit log stay. The table is empty until an owner changes it, and then it has one row. */
export const entryTimes = snakeCase.table("louver_entry_times", {
  id: text().primaryKey(),
  times: json(EntryTimesSchema),
});
