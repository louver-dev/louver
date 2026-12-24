import type { EnvironmentId, ProjectId } from "@louver/contracts/id";
import { index, snakeCase, text } from "drizzle-orm/sqlite-core";
import * as Schema from "effect/Schema";

import { createdAt, id, json } from "./columns.ts";

export const auditEvents = snakeCase.table(
  "louver_audit_events",
  {
    id: id<string>(),
    createdAt: createdAt(),
    actorId: text(),
    projectId: text().$type<ProjectId>(),
    environmentId: text().$type<EnvironmentId>(),
    event: json(Schema.Record(Schema.String, Schema.Json)),
  },
  (table) => [
    index("louver_audit_events_project_idx").on(table.projectId, table.id),
  ]
);
