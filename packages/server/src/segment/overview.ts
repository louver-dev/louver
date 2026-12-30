import type { ProjectId } from "@louver/contracts/id";
import type { SegmentOverviewSchema } from "@louver/contracts/segment/overview";
import type { KeyList, Segment } from "@louver/core/ruleset/segment";
import { Database } from "@louver/db/database";
import { eq } from "drizzle-orm";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";

import { emptySegment } from "#server/ruleset/current-config.ts";
import {
  currentRevisionsReader,
  savedSegments,
} from "#server/ruleset/current-revisions.ts";
import {
  inEachEnvironment,
  showSaved,
  visibleItems,
} from "#server/ruleset/in-each-environment.ts";
import { environmentsReader } from "#server/ruleset/served-environments.ts";

import { segmentUsesReader, usesBySegment } from "./uses.ts";

const keysIn = (lists: readonly KeyList[]) =>
  new Set(
    Arr.flatMap(lists, ({ keys, kind }) =>
      Arr.map(keys, (key) => `${kind} ${key}`)
    )
  );

const summaryOf = ({ excluded, included, rules }: Segment) => {
  const never = keysIn(excluded);

  return {
    excluded: never.size,
    included: keysIn(included).difference(never).size,
    rules: rules.length,
  };
};

/** Reads all segments of a project with an overview of each environment and the flags that use them. Pass the `revisions` that it returned last, and it loads only the configurations that somebody saved since then. It does not check the role of the caller. */
export const segmentOverviewReader = Effect.gen(function* () {
  const { select, snapshot, tables } = yield* Database;
  const { segments } = tables;
  const readEnvironments = yield* environmentsReader;

  const readRevisions = yield* currentRevisionsReader(
    savedSegments,
    showSaved(summaryOf)
  );

  const readUses = yield* segmentUsesReader;

  return Effect.fnUntraced(function* (
    projectId: ProjectId,
    before?: {
      readonly ofFlags: Effect.Success<ReturnType<typeof readUses>>;
      readonly ofSegments: Effect.Success<ReturnType<typeof readRevisions>>;
    }
  ) {
    const environments = yield* readEnvironments(projectId);

    const found = yield* select()
      .from(segments)
      .where(eq(segments.projectId, projectId))
      .orderBy(segments.id);

    const project = { environments, projectId };
    const ofSegments = yield* readRevisions(project, before?.ofSegments);
    const ofFlags = yield* readUses(project, before?.ofFlags);
    const usesOf = usesBySegment(ofFlags);

    const items = Arr.map(
      found,
      (segment) =>
        ({
          ...segment,
          environments: inEachEnvironment(
            ofSegments,
            segment.id,
            summaryOf(emptySegment)
          ),
          uses: usesOf(segment.key),
        }) satisfies typeof SegmentOverviewSchema.Type
    );

    return { items, revisions: { ofFlags, ofSegments } };
  }, snapshot);
});

/** Like `segmentOverviewReader`, for a caller. It fails with `ProjectNotFound` if the caller has no role in the project. */
export const visibleSegmentsReader = Effect.map(
  segmentOverviewReader,
  visibleItems
);
