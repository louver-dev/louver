import { FlagConfigSchema, VariantsSchema } from "@louver/contracts/flag";
import type { EnvironmentId, FlagId, ProjectId } from "@louver/contracts/id";
import type { EntityKey } from "@louver/contracts/key";
import { DefaultVariantsSchema } from "@louver/contracts/project-flag";
import type { Description, Name } from "@louver/contracts/text";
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

const id = <Id extends string>() => text().$type<Id>().primaryKey();
const createdAt = () => integer({ mode: "timestamp_ms" }).notNull();
const key = () => text().$type<EntityKey>().notNull();
const name = () => text().$type<Name>().notNull();

export const projects = snakeCase.table("louver_projects", {
  id: id<ProjectId>(),
  key: key().unique(),
  name: name(),
  createdAt: createdAt(),
});

const projectId = () =>
  text()
    .$type<ProjectId>()
    .notNull()
    .references(() => projects.id, { onDelete: "cascade" });

export const environments = snakeCase.table(
  "louver_environments",
  {
    id: id<EnvironmentId>(),
    projectId: projectId(),
    key: key(),
    name: name(),
    version: integer().notNull(),
    createdAt: createdAt(),
  },
  (table) => [unique().on(table.projectId, table.key)]
);

export const flags = snakeCase.table(
  "louver_flags",
  {
    id: id<FlagId>(),
    projectId: projectId(),
    key: key(),
    name: name(),
    description: text().$type<Description>().notNull(),
    clientSide: integer({ mode: "boolean" }).notNull(),
    salt: text().notNull(),
    variants: json(VariantsSchema),
    defaultVariants: json(DefaultVariantsSchema),
    revision: integer().notNull(),
    createdAt: createdAt(),
  },
  (table) => [unique().on(table.projectId, table.key)]
);

export const flagRevisions = snakeCase.table(
  "louver_flag_revisions",
  {
    flagId: text()
      .$type<FlagId>()
      .notNull()
      .references(() => flags.id, { onDelete: "cascade" }),
    environmentId: text()
      .$type<EnvironmentId>()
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
    flagId: text().$type<FlagId>().notNull(),
    environmentId: text().$type<EnvironmentId>().notNull(),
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
  id: id<string>(),
  createdAt: createdAt(),
  actorId: text(),
  projectId: text().$type<ProjectId>(),
  environmentId: text().$type<EnvironmentId>(),
  event: json(Schema.Record(Schema.String, Schema.Json)),
});
