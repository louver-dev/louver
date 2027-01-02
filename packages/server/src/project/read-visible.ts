import type { ProjectId } from "@louver/contracts/id";
import type { EffectDrizzleQueryError } from "drizzle-orm/effect-core/errors";
import * as Effect from "effect/Effect";

import { requireVisible } from "./access.ts";

/** Runs a `read` of a project for a caller. It fails with `ProjectNotFound` if the caller has no role in the project. A failed query is a defect. */
export const readVisible = <A, E, R>(
  projectId: ProjectId,
  read: Effect.Effect<A, E | EffectDrizzleQueryError, R>
) =>
  requireVisible(projectId).pipe(
    Effect.andThen(read),
    Effect.catchTag("EffectDrizzleQueryError", Effect.die)
  );
