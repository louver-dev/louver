import { DefaultVariantsSchema } from "@louver/contracts/flag/flag";
import { TagsSchema } from "@louver/contracts/flag/tags";
import type { EnvironmentId, FlagIdSchema } from "@louver/contracts/id";
import {
  FlagConfigSchema,
  VariantsSchema,
} from "@louver/contracts/ruleset/flag";
import type { Description } from "@louver/contracts/text";
import type { UserId } from "@louver/contracts/user/user";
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

export const flags = snakeCase.table(
  "louver_flags",
  {
    id: id<typeof FlagIdSchema.Type>(),
    projectId: projectId(),
    key: key(),
    name: name(),
    description: text().$type<Description>().notNull(),
    tags: json(TagsSchema).default([]),
    maintainerId: text().$type<UserId>(),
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
    environmentId: environmentId(),
    revision: integer().notNull(),
    config: json(FlagConfigSchema),
    actorId: text(),
    createdAt: createdAt(),
    keyDeletedAt: integer({ mode: "timestamp_ms" }),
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
  (table) =>
    currentRevision(
      "louver_flag_configs",
      [table.flagId, table.environmentId, table.revision],
      [
        flagRevisions.flagId,
        flagRevisions.environmentId,
        flagRevisions.revision,
      ]
    )
);
