import { FlagConfigSchema, VariantsSchema } from "@louver/contracts/flag";
import type { EnvironmentId, FlagIdSchema } from "@louver/contracts/id";
import { DefaultVariantsSchema } from "@louver/contracts/project-flag";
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

import { createdAt, id, json, key, name } from "#db/schema/sqlite/columns.ts";
import { environments, projectId } from "#db/schema/sqlite/projects.ts";

export const flags = snakeCase.table(
  "louver_flags",
  {
    id: id<typeof FlagIdSchema.Type>(),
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
      .$type<typeof FlagIdSchema.Type>()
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
    flagId: text().$type<typeof FlagIdSchema.Type>().notNull(),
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
