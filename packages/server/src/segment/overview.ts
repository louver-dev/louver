import type { ProjectId } from "@louver/contracts/id";
import type { SegmentOverviewSchema } from "@louver/contracts/segment/overview";
import type { KeyList, Segment } from "@louver/core/ruleset/segment";
import { Database } from "@louver/db/database";
import { and, eq, getColumns } from "drizzle-orm";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";

import {
  emptySegment,
  isCurrentSegmentRevision,
} from "../ruleset/current-config.ts";
import { eachEnvironmentReader } from "../ruleset/in-each-environment.ts";
import { segmentUsesReader } from "./uses.ts";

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

/** Reads all segments of a project with an overview of each environment and the flags that use them. It does not check the role of the caller. */
export const segmentOverviewReader = Effect.gen(function* () {
  const { select, snapshot, tables } = yield* Database;
  const { segmentConfigs, segmentRevisions, segments } = tables;
  const readEnvironments = yield* eachEnvironmentReader;
  const readUses = yield* segmentUsesReader;

  return Effect.fnUntraced(function* (projectId: ProjectId) {
    const inEachEnvironment = yield* readEnvironments(projectId);

    const found = yield* select()
      .from(segments)
      .where(eq(segments.projectId, projectId))
      .orderBy(segments.id);

    const revisions = yield* select(getColumns(segmentRevisions))
      .from(segments)
      .innerJoin(segmentConfigs, eq(segmentConfigs.segmentId, segments.id))
      .crossJoin(segmentRevisions)
      .where(
        and(eq(segments.projectId, projectId), isCurrentSegmentRevision(tables))
      );

    const usesOf = yield* readUses(projectId);
    const saved = Map.groupBy(revisions, ({ segmentId }) => segmentId);

    return Arr.map(
      found,
      (segment) =>
        ({
          ...segment,
          environments: inEachEnvironment(
            saved.get(segment.id) ?? [],
            (config = emptySegment) => summaryOf(config)
          ),
          uses: usesOf(segment.key),
        }) satisfies typeof SegmentOverviewSchema.Type
    );
  }, snapshot);
});
