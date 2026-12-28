import { RevisionConflict } from "@louver/contracts/flag/config";
import { InvalidConfig } from "@louver/contracts/invalid-input";
import type { EntityKey } from "@louver/contracts/key";
import type { Forbidden } from "@louver/contracts/project/access";
import { EnvironmentNotFound } from "@louver/contracts/project/environment";
import type { ProjectNotFound } from "@louver/contracts/project/project";
import { SegmentSchema } from "@louver/contracts/ruleset/segment";
import type {
  CurrentSegmentConfigSchema,
  SegmentConfigRefSchema,
  SegmentRevisionSchema,
} from "@louver/contracts/segment/config";
import type { ProjectSegmentSchema } from "@louver/contracts/segment/segment";
import { SegmentNotFound } from "@louver/contracts/segment/segment";
import { Database } from "@louver/db/database";
import { and, desc, eq } from "drizzle-orm";
import type { EffectDrizzleQueryError as QueryFailed } from "drizzle-orm/effect-core/errors";
import * as Context from "effect/Context";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";

import { Actor } from "../audit/actor.ts";
import { Audit, events } from "../audit/audit.ts";
import { issuesOf } from "../input/issues.ts";
import { ProjectRows } from "../project/rows.ts";
import {
  emptySegment,
  isCurrentSegmentRevision,
} from "../ruleset/current-config.ts";
import { isOnPage } from "../ruleset/revision-page.ts";

const decodeSegment = Schema.decodeEffect(SegmentSchema, { errors: "all" });

type ConfigRef = typeof SegmentConfigRefSchema.Type;

type CurrentConfig = typeof CurrentSegmentConfigSchema.Type;

type Missing = EnvironmentNotFound | SegmentNotFound;

type Refused = Forbidden | InvalidConfig | ProjectNotFound | RevisionConflict;

/** The configuration of a segment in each environment. Only `save` checks the role of the caller. */
export class SegmentConfigs extends Context.Service<
  SegmentConfigs,
  {
    /** Returns the current configuration. A segment that nobody has configured is empty and has revision 0. */
    readonly read: (ref: ConfigRef) => Effect.Effect<
      CurrentConfig &
        Pick<typeof ProjectSegmentSchema.Type, "key"> & {
          readonly environmentKey: EntityKey;
        },
      Missing | QueryFailed
    >;
    /** Returns one page of the saved revisions, newest first. A page with large configs is shorter. */
    readonly history: (
      ref: ConfigRef & { readonly before?: number }
    ) => Effect.Effect<
      readonly (typeof SegmentRevisionSchema.Type)[],
      Missing | QueryFailed
    >;
    readonly save: (
      input: ConfigRef &
        Pick<CurrentConfig, "config"> & { readonly expectedRevision: number }
    ) => Effect.Effect<CurrentConfig, Missing | Refused>;
  }
>()("@louver/server/segment/configs/SegmentConfigs") {
  static readonly layer = Layer.effect(
    this,
    Effect.gen(function* () {
      const { insert, select, tables } = yield* Database;
      const audit = yield* Audit;
      const { changeServed, writeProject } = yield* ProjectRows;

      const { environments, segmentConfigs, segmentRevisions, segments } =
        tables;

      const read = Effect.fnUntraced(function* ({
        environmentId,
        projectId,
        segmentId,
      }: ConfigRef) {
        const [row] = yield* select({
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
          .leftJoin(segmentRevisions, isCurrentSegmentRevision(tables))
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

      const history = Effect.fnUntraced(function* ({
        before,
        ...ref
      }: ConfigRef & { readonly before?: number }) {
        yield* read(ref);

        return yield* select({
          actorId: segmentRevisions.actorId,
          config: segmentRevisions.config,
          createdAt: segmentRevisions.createdAt,
          revision: segmentRevisions.revision,
        })
          .from(segmentRevisions)
          .where(
            isOnPage(select, segmentRevisions, {
              before,
              saved: and(
                eq(segmentRevisions.segmentId, ref.segmentId),
                eq(segmentRevisions.environmentId, ref.environmentId)
              ),
            })
          )
          .orderBy(desc(segmentRevisions.revision));
      });

      const write = Effect.fnUntraced(function* ({
        config,
        expectedRevision,
        ...ref
      }: Parameters<SegmentConfigs["Service"]["save"]>[0]) {
        const {
          environmentKey,
          key,
          revision: currentRevision,
        } = yield* read(ref);

        if (currentRevision !== expectedRevision) {
          return yield* new RevisionConflict({ currentRevision });
        }

        const valid = yield* decodeSegment(config).pipe(
          Effect.mapError(
            (invalid) => new InvalidConfig({ issues: issuesOf(invalid) })
          )
        );

        const { environmentId, projectId, segmentId } = ref;
        const revision = currentRevision + 1;

        yield* insert(segmentRevisions).values({
          actorId: yield* Actor,
          config: valid,
          createdAt: yield* DateTime.nowAsDate,
          environmentId,
          revision,
          segmentId,
        });

        yield* insert(segmentConfigs)
          .values({ environmentId, revision, segmentId })
          .onConflictDoUpdate({
            set: { revision },
            target: [segmentConfigs.segmentId, segmentConfigs.environmentId],
          });

        yield* changeServed(projectId, environmentId);

        yield* audit.record(
          events["segmentConfig.saved"].make({
            ...ref,
            environmentKey,
            key,
            revision,
          })
        );

        return { config: valid, revision };
      });

      return SegmentConfigs.of({
        history,
        read,
        save: (input) => writeProject(input.projectId, "editor", write(input)),
      });
    })
  ).pipe(Layer.provide(ProjectRows.layer));
}
