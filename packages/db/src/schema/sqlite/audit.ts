import type { EnvironmentId, ProjectId } from "@louver/contracts/id";
import { snakeCase, text } from "drizzle-orm/sqlite-core";
import * as Schema from "effect/Schema";

import { createdAt, id, json } from "#db/schema/sqlite/columns.ts";

export const auditEvents = snakeCase.table("louver_audit_events", {
  id: id<string>(),
  createdAt: createdAt(),
  actorId: text(),
  projectId: text().$type<ProjectId>(),
  environmentId: text().$type<EnvironmentId>(),
  event: json(Schema.Record(Schema.String, Schema.Json)),
});
