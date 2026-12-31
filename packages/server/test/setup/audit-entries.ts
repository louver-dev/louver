import { AuditRecordIdSchema, subjectOf } from "@louver/contracts/audit/event";
import type { AuditFilterSchema } from "@louver/contracts/audit/filter";
import type { EnvironmentId, ProjectId } from "@louver/contracts/id";
import { Database } from "@louver/db/database";
import { events } from "@louver/server/audit";
import { AuditLog } from "@louver/server/audit-log";
import * as Arr from "effect/Array";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";

import { named, newId } from "./shop.ts";

/** Stores one new entry of the audit log for each actor, in this order, for the environment if there is one. */
export const storeEntries = Effect.fnUntraced(function* (
  projectId: ProjectId,
  actorIds: readonly string[],
  environmentId?: EnvironmentId
) {
  const db = yield* Database;
  const createdAt = yield* DateTime.nowAsDate;
  const { key } = named("shop");
  const event = events["project.renamed"].make({ key, projectId });

  const entries = yield* Effect.forEach(
    actorIds,
    (actorId) =>
      Effect.map(newId, (id) => ({
        id: AuditRecordIdSchema.make(id),
        subject: subjectOf(event),
        actorId,
        createdAt,
        environmentId,
        event,
        projectId,
      })),
    { concurrency: 1 }
  );

  yield* db.insert(db.tables.auditEvents).values(entries);
});

/** What happened in a project, newest first, as far as a filter lets it through. */
export const selectFrom = Effect.fnUntraced(function* (
  projectId: ProjectId,
  filter: typeof AuditFilterSchema.Type
) {
  const { ofProject } = yield* AuditLog;
  const entries = yield* ofProject({ ...filter, projectId });

  return Arr.map(entries, ({ event }) => event._tag);
});
