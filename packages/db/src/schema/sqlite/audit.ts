import type {
  AuditRecordIdSchema,
  AuditSubject,
} from "@louver/contracts/audit-event";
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
    projectId: text().$type<ProjectId>(),
    environmentId: text().$type<EnvironmentId>(),
    subject: text().$type<AuditSubject>().notNull(),
    event: json(Schema.Record(Schema.String, Schema.Json)),
  },
  (table) => [
    index("louver_audit_log_project_idx").on(table.projectId, table.id),
  ]
);
