import { InvalidConfig } from "@louver/contracts/invalid-input";
import { EnvironmentNotFound } from "@louver/contracts/project/environment";
import { SegmentSchema } from "@louver/contracts/ruleset/segment";
import type { SegmentConfigRefSchema } from "@louver/contracts/segment/config";
import { SegmentNotFound } from "@louver/contracts/segment/segment";
import type { Segment } from "@louver/core/ruleset/segment";
import { Database } from "@louver/db/database";
import { and, eq } from "drizzle-orm";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as Struct from "effect/Struct";

import { events } from "#server/audit/audit.ts";
import { issuesOf } from "#server/input/issues.ts";
import { configStore } from "#server/ruleset/config-store.ts";
import {
  emptySegment,
  isCurrentSegmentRevision,
} from "#server/ruleset/current-config.ts";
import { savedSegments } from "#server/ruleset/current-revisions.ts";

const decodeSegment = Schema.decodeEffect(SegmentSchema, { errors: "all" });

type ConfigRef = typeof SegmentConfigRefSchema.Type;

/** The configuration of a segment in each environment. A segment that nobody has configured is empty and has revision 0. */
export const segmentConfigStore = Effect.gen(function* () {
  const db = yield* Database;

  const { environments, segmentConfigs, segmentRevisions, segments } =
    db.tables;

  const read = Effect.fnUntraced(function* ({
    environmentId,
    projectId,
    segmentId,
  }: ConfigRef) {
    const [row] = yield* db
      .select({
        config: segmentRevisions.config,
        environmentKey: environments.key,
        key: segments.key,
        revision: segmentRevisions.revision,
      })
      .from(segments)
      .leftJoin(
        environments,
        and(
          eq(environments.id, environmentId),
          eq(environments.projectId, segments.projectId)
        )
      )
      .leftJoin(
        segmentConfigs,
        and(
          eq(segmentConfigs.segmentId, segments.id),
          eq(segmentConfigs.environmentId, environments.id)
        )
      )
      .leftJoin(segmentRevisions, isCurrentSegmentRevision(db.tables))
      .where(
        and(eq(segments.id, segmentId), eq(segments.projectId, projectId))
      );

    if (row === undefined) {
      return yield* new SegmentNotFound({ segmentId });
    }

    if (row.environmentKey === null) {
      return yield* new EnvironmentNotFound({ environmentId });
    }

    return {
      config: row.config ?? emptySegment,
      environmentKey: row.environmentKey,
      key: row.key,
      revision: row.revision ?? 0,
    };
  });

  return yield* configStore({
    read,
    check: (config: Segment) =>
      Effect.mapError(
        decodeSegment(config),
        (invalid) => new InvalidConfig({ issues: issuesOf(invalid) })
      ),
    eventOf: (ref: ConfigRef, { environmentKey, key }, revision) =>
      events["segmentConfig.saved"].make({
        ...Struct.pick(ref, ["environmentId", "projectId", "segmentId"]),
        environmentKey,
        key,
        revision,
      }),
    idOf: ({ segmentId }) => segmentId,
    tables: savedSegments(db.tables),
  });
});
