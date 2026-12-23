import { FlagConfigSchema, FlagSchema } from "@louver/contracts/flag";
import {
  customType,
  foreignKey,
  index,
  integer,
  primaryKey,
  snakeCase,
  text,
  unique,
} from "drizzle-orm/sqlite-core";
import { Schema, flow } from "effect";

import { checkJson } from "#db/schema/json.ts";

const json = <Value>(schema: Schema.ConstraintCodec<Value, Value>) =>
  customType<{ data: Value; driverData: unknown }>({
    codec: "text:json",
    dataType: () => "text",
    fromDriver: checkJson(schema),
    toDriver: flow(checkJson(schema), JSON.stringify),
  })().notNull();

const id = () => text().primaryKey();
const createdAt = () => integer({ mode: "timestamp_ms" }).notNull();

export const projects = snakeCase.table("louver_projects", {
  id: id(),
  key: text().notNull().unique(),
  name: text().notNull(),
  createdAt: createdAt(),
});

const projectId = () =>
  text()
    .notNull()
    .references(() => projects.id, { onDelete: "cascade" });

export const environments = snakeCase.table(
  "louver_environments",
  {
    id: id(),
    projectId: projectId(),
    key: text().notNull(),
    name: text().notNull(),
    version: integer().notNull(),
    createdAt: createdAt(),
  },
  (table) => [unique().on(table.projectId, table.key)]
);

export const flags = snakeCase.table(
  "louver_flags",
  {
    id: id(),
    projectId: projectId(),
    key: text().notNull(),
    name: text().notNull(),
    description: text().notNull(),
    clientSide: integer({ mode: "boolean" }).notNull(),
    salt: text().notNull(),
    variants: json(FlagSchema.fields.variants),
    createdAt: createdAt(),
  },
  (table) => [unique().on(table.projectId, table.key)]
);

export const flagRevisions = snakeCase.table(
  "louver_flag_revisions",
  {
    flagId: text()
      .notNull()
      .references(() => flags.id, { onDelete: "cascade" }),
    environmentId: text()
      .notNull()
      .references(() => environments.id, { onDelete: "cascade" }),
    revision: integer().notNull(),
    config: json(FlagConfigSchema),
    actorId: text(),
    createdAt: createdAt(),
  },
  (table) => [
    primaryKey({
      columns: [table.flagId, table.environmentId, table.revision],
    }),
    index("louver_flag_revisions_environment_idx").on(table.environmentId),
  ]
);

export const flagConfigs = snakeCase.table(
  "louver_flag_configs",
  {
    flagId: text().notNull(),
    environmentId: text().notNull(),
    revision: integer().notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.flagId, table.environmentId] }),
    foreignKey({
      name: "louver_flag_configs_revision_fk",
      columns: [table.flagId, table.environmentId, table.revision],
      foreignColumns: [
        flagRevisions.flagId,
        flagRevisions.environmentId,
        flagRevisions.revision,
      ],
    }).onDelete("cascade"),
    index("louver_flag_configs_environment_idx").on(table.environmentId),
  ]
);

export const auditEvents = snakeCase.table("louver_audit_events", {
  id: id(),
  createdAt: createdAt(),
  actorId: text(),
  projectId: text(),
  environmentId: text(),
  event: json(Schema.Record(Schema.String, Schema.Json)),
});
