import type { ExistingSegmentsSchema } from "@louver/contracts/flag/list/existing";
import type { ProjectNotFound } from "@louver/contracts/project/project";
import { Database } from "@louver/db/database";
import * as Arr from "effect/Array";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as HashSet from "effect/HashSet";
import * as Layer from "effect/Layer";

import { ProjectRows } from "#server/project/rows.ts";

/** Answers what people want to see of the segments of a project. Everything fails with `ProjectNotFound` if the caller has no role in the project. */
export class SegmentLists extends Context.Service<
  SegmentLists,
  {
    /** Which of these places the project has: the segment and the environment are both there. */
    readonly existing: (
      question: typeof ExistingSegmentsSchema.Type
    ) => Effect.Effect<
      (typeof ExistingSegmentsSchema.Type)["places"],
      ProjectNotFound
    >;
  }
>()("@louver/server/segment/lists/SegmentLists") {
  static readonly layer = Layer.effect(
    this,
    Effect.gen(function* () {
      const { select, tables } = yield* Database;
      const { listOfProject } = yield* ProjectRows;
      const { environments, segments } = tables;

      return SegmentLists.of({
        existing: Effect.fn("SegmentLists.existing")(function* ({
          places,
          projectId,
        }) {
          const inProject = yield* listOfProject(
            projectId,
            segments,
            select({ id: segments.id }).from(segments)
          );

          const around = yield* listOfProject(
            projectId,
            environments,
            select({ id: environments.id }).from(environments)
          );

          const segmentIds = HashSet.fromIterable(
            Arr.map(inProject, ({ id }) => id)
          );

          const environmentIds = HashSet.fromIterable(
            Arr.map(around, ({ id }) => id)
          );

          return Arr.filter(
            places,
            ({ environmentId, segmentId }) =>
              HashSet.has(segmentIds, segmentId) &&
              HashSet.has(environmentIds, environmentId)
          );
        }),
      });
    })
  ).pipe(Layer.provide(ProjectRows.layer));
}
