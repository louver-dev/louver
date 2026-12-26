import type { EnvironmentId, ProjectId } from "@louver/contracts/id";
import type { EntityKey } from "@louver/contracts/key";
import { Database } from "@louver/db/database";
import { and, eq, inArray } from "drizzle-orm";
import * as Effect from "effect/Effect";
import * as Record from "effect/Record";

import { emptySegment, isCurrentSegmentRevision } from "./current-config.ts";

const mostKeysInQuery = 50;

/** Reads the segments of a project as an environment serves them: all of them, or at least the ones with the given keys. SQLite on Cloudflare takes only 100 parameters, so many keys lead to all segments. */
export const segmentReader = Effect.gen(function* () {
  const { select, tables } = yield* Database;
  const { segmentConfigs, segmentRevisions, segments } = tables;

  return Effect.fnUntraced(function* ({
    environmentId,
    keys,
    projectId,
  }: {
    readonly environmentId: EnvironmentId;
    readonly keys?: readonly EntityKey[];
    readonly projectId: ProjectId;
  }) {
    const rows = yield* select({
      key: segments.key,
      config: segmentRevisions.config,
    })
      .from(segments)
      .leftJoin(
        segmentConfigs,
        and(
          eq(segmentConfigs.segmentId, segments.id),
          eq(segmentConfigs.environmentId, environmentId)
        )
      )
      .leftJoin(segmentRevisions, isCurrentSegmentRevision(tables))
      .where(
        and(
          eq(segments.projectId, projectId),
          keys === undefined || keys.length > mostKeysInQuery
            ? undefined
            : inArray(segments.key, keys)
        )
      );

    return Record.fromIterableWith(rows, ({ config, key }) => [
      key,
      config ?? emptySegment,
    ]);
  });
});
