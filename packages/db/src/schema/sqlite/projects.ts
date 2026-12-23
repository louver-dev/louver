import type { EnvironmentId, ProjectId } from "@louver/contracts/id";
import { integer, snakeCase, text, unique } from "drizzle-orm/sqlite-core";

import { createdAt, id, key, name } from "#db/schema/sqlite/columns.ts";

export const projects = snakeCase.table("louver_projects", {
  id: id<ProjectId>(),
  key: key().unique(),
  name: name(),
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
    version: integer().notNull(),
    createdAt: createdAt(),
  },
  (table) => [unique().on(table.projectId, table.key)]
);
