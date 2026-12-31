import type { ProjectId } from "@louver/contracts/id";
import { ProjectNotFound } from "@louver/contracts/project/project";
import { Database } from "@louver/db/database";
import { eq } from "drizzle-orm";
import * as Effect from "effect/Effect";

/** Reads the version of a project, which is a new one after each change of something in it. It does not check the role of the caller. */
export const projectVersionReader = Effect.gen(function* () {
  const db = yield* Database;
  const { projects } = db.tables;

  return Effect.fnUntraced(function* (projectId: ProjectId) {
    const [project] = yield* db
      .select({ version: projects.versionId })
      .from(projects)
      .where(eq(projects.id, projectId));

    return project?.version ?? (yield* new ProjectNotFound({ projectId }));
  });
});
