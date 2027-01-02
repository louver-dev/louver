import type { EnvironmentId } from "@louver/contracts/id";
import { SegmentSchema } from "@louver/contracts/ruleset/segment";
import type { SegmentIdSchema } from "@louver/contracts/segment/id";
import type { Description } from "@louver/contracts/text";
import {
  index,
  integer,
  primaryKey,
  snakeCase,
  text,
  unique,
} from "drizzle-orm/sqlite-core";

import { createdAt, id, json, key, name } from "./columns.ts";
import { currentRevision } from "./current-revision.ts";
import { environmentId, projectId } from "./projects.ts";

export const segments = snakeCase.table(
  "louver_segments",
  {
    id: id<typeof SegmentIdSchema.Type>(),
    projectId: projectId(),
    key: key(),
    name: name(),
    description: text().$type<Description>().notNull(),
    revision: integer().notNull().default(1),
    createdAt: createdAt(),
  },
  (table) => [unique().on(table.projectId, table.key)]
);

export const segmentRevisions = snakeCase.table(
  "louver_segment_revisions",
  {
    segmentId: text()
      .$type<typeof SegmentIdSchema.Type>()
      .notNull()
      .references(() => segments.id, { onDelete: "cascade" }),
    environmentId: environmentId(),
    revision: integer().notNull(),
    config: json(SegmentSchema),
    actorId: text(),
    createdAt: createdAt(),
    keyDeletedAt: integer({ mode: "timestamp_ms" }),
  },
  (table) => [
    primaryKey({
      columns: [table.segmentId, table.environmentId, table.revision],
    }),
    index("louver_segment_revisions_environment_idx").on(table.environmentId),
  ]
);

export const segmentConfigs = snakeCase.table(
  "louver_segment_configs",
  {
    segmentId: text().$type<typeof SegmentIdSchema.Type>().notNull(),
    environmentId: text().$type<EnvironmentId>().notNull(),
    revision: integer().notNull(),
  },
  (table) =>
    currentRevision(
      "louver_segment_configs",
      [table.segmentId, table.environmentId, table.revision],
      [
        segmentRevisions.segmentId,
        segmentRevisions.environmentId,
        segmentRevisions.revision,
      ]
    )
);
