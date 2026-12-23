import type { ProjectId } from "@louver/contracts/id";
import { ProjectNotFound } from "@louver/contracts/project";
import { Database } from "@louver/db/database";
import { eq } from "drizzle-orm";
import * as Effect from "effect/Effect";

import { requireVisible } from "~/project/access.ts";

/** Makes a function that lists what belongs to a project. It fails with `ProjectNotFound` if the project does not exist, or if the caller has no role in it. */
export const makeListOfProject = Effect.gen(function* () {
  const db = yield* Database;
  const { projects } = db.tables;

  return Effect.fnUntraced(function* <Row, E>(
    projectId: ProjectId,
    query: Effect.Effect<readonly Row[], E>
  ) {
    yield* requireVisible(projectId);

    const rows = yield* Effect.orDie(query);

    if (rows.length > 0) {
      return rows;
    }

    const found = yield* db
      .select({ id: projects.id })
      .from(projects)
      .where(eq(projects.id, projectId))
      .pipe(Effect.orDie);

    return found.length === 0
      ? yield* new ProjectNotFound({ projectId })
      : rows;
  });
});
