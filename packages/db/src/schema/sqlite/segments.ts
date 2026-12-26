import type { EnvironmentId } from "@louver/contracts/id";
import { SegmentSchema } from "@louver/contracts/ruleset/segment";
import type { SegmentIdSchema } from "@louver/contracts/segment/id";
import type { Description } from "@louver/contracts/text";
import {
  foreignKey,
  index,
  integer,
  primaryKey,
  snakeCase,
  text,
  unique,
} from "drizzle-orm/sqlite-core";

import { createdAt, id, json, key, name } from "./columns.ts";
import { environments, projectId } from "./projects.ts";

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
    environmentId: text()
      .$type<EnvironmentId>()
      .notNull()
      .references(() => environments.id, { onDelete: "cascade" }),
    revision: integer().notNull(),
    config: json(SegmentSchema),
    actorId: text(),
    createdAt: createdAt(),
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
  (table) => [
    primaryKey({ columns: [table.segmentId, table.environmentId] }),
    foreignKey({
      name: "louver_segment_configs_revision_fk",
      columns: [table.segmentId, table.environmentId, table.revision],
      foreignColumns: [
        segmentRevisions.segmentId,
        segmentRevisions.environmentId,
        segmentRevisions.revision,
      ],
    }).onDelete("cascade"),
    index("louver_segment_configs_environment_idx").on(table.environmentId),
  ]
);
