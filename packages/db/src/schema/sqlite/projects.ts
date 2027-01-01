import type {
  EnvironmentId,
  ProjectId,
  SdkKeyIdSchema,
} from "@louver/contracts/id";
import type { ProjectRole } from "@louver/contracts/project/access";
import type { SdkKeyKind } from "@louver/contracts/sdk/key";
import type { UserId } from "@louver/contracts/user/user";
import {
  index,
  integer,
  primaryKey,
  snakeCase,
  text,
  unique,
} from "drizzle-orm/sqlite-core";

import { createdAt, id, key, name } from "./columns.ts";

export const projects = snakeCase.table("louver_projects", {
  id: id<ProjectId>(),
  key: key().unique(),
  name: name(),
  versionId: text().notNull().default(""),
  createdAt: createdAt(),
});

export const projectId = () =>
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
    adminsOnly: integer({ mode: "boolean" }).notNull().default(false),
    version: integer().notNull(),
    versionId: text().notNull().default(""),
    createdAt: createdAt(),
  },
  (table) => [unique().on(table.projectId, table.key)]
);

export const environmentId = () =>
  text()
    .$type<EnvironmentId>()
    .notNull()
    .references(() => environments.id, { onDelete: "cascade" });

export const sdkKeys = snakeCase.table(
  "louver_sdk_keys",
  {
    id: id<typeof SdkKeyIdSchema.Type>(),
    environmentId: environmentId(),
    kind: text().$type<SdkKeyKind>().notNull(),
    name: name(),
    secretHash: text().notNull().unique(),
    lastCharacters: text().notNull(),
    createdAt: createdAt(),
  },
  (table) => [index("louver_sdk_keys_environment_idx").on(table.environmentId)]
);

export const members = snakeCase.table(
  "louver_members",
  {
    projectId: projectId(),
    userId: text().$type<UserId>().notNull(),
    role: text().$type<ProjectRole>().notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.projectId, table.userId] }),
    index("louver_members_user_idx").on(table.userId),
  ]
);
