import { RevisionConflict } from "@louver/contracts/flag/config";
import type { ProjectId } from "@louver/contracts/id";
import type { InvalidConfig } from "@louver/contracts/invalid-input";
import { KeyTaken } from "@louver/contracts/key";
import type { Forbidden } from "@louver/contracts/project/access";
import type { EnvironmentNotFound } from "@louver/contracts/project/environment";
import type { ProjectNotFound } from "@louver/contracts/project/project";
import type {
  CurrentSegmentConfigSchema,
  SegmentConfigRefSchema,
  SegmentRevisionSchema,
} from "@louver/contracts/segment/config";
import { SegmentIdSchema } from "@louver/contracts/segment/id";
import type { SegmentOverviewSchema } from "@louver/contracts/segment/overview";
import type {
  ProjectSegmentSchema,
  SegmentDetailsSchema,
  SegmentRefSchema,
} from "@louver/contracts/segment/segment";
import {
  SegmentInUse,
  SegmentNotFound,
} from "@louver/contracts/segment/segment";
import { Database } from "@louver/db/database";
import { and, eq } from "drizzle-orm";
import * as Context from "effect/Context";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Struct from "effect/Struct";

import { Audit, events } from "../audit/audit.ts";
import { requireVisible } from "../project/access.ts";
import { ProjectRows } from "../project/rows.ts";
import { SegmentConfigs } from "./configs.ts";
import { segmentOverviewReader } from "./overview.ts";
import { segmentUsesReader } from "./uses.ts";

type ProjectSegment = typeof ProjectSegmentSchema.Type;

type SegmentRef = typeof SegmentRefSchema.Type;

type SegmentMissing = ProjectNotFound | SegmentNotFound;

type ConfigMissing = EnvironmentNotFound | SegmentMissing;

type SaveRefused = Forbidden | InvalidConfig | RevisionConflict;

/** Manages the segments of a project. A segment is a group of users that the rules of many flags can use. */
export class Segments extends Context.Service<
  Segments,
  {
    readonly list: (
      projectId: ProjectId
    ) => Effect.Effect<readonly ProjectSegment[], ProjectNotFound>;
    /** Returns every segment with who is in it in each environment, and the flags that use it. Do not call it in a transaction of your app, because a change at the same time can then mix old and new segments. */
    readonly overview: (
      projectId: ProjectId
    ) => Effect.Effect<
      readonly (typeof SegmentOverviewSchema.Type)[],
      ProjectNotFound
    >;
    readonly get: (
      segment: SegmentRef
    ) => Effect.Effect<ProjectSegment, SegmentMissing>;
    /** Creates a segment. It is empty in each environment until you call `saveConfig`. */
    readonly create: (
      input: typeof SegmentDetailsSchema.Type &
        Pick<ProjectSegment, "key" | "projectId">
    ) => Effect.Effect<ProjectSegment, Forbidden | KeyTaken | ProjectNotFound>;
    /** Changes the name and the description. Fails with `RevisionConflict` if somebody else changed them after `expectedRevision`. */
    readonly update: (
      input: SegmentRef &
        typeof SegmentDetailsSchema.Type & { readonly expectedRevision: number }
    ) => Effect.Effect<
      ProjectSegment,
      Forbidden | RevisionConflict | SegmentMissing
    >;
    /** Deletes a segment. Fails with `SegmentInUse` if a flag still uses it. */
    readonly delete: (
      segment: SegmentRef
    ) => Effect.Effect<void, Forbidden | SegmentInUse | SegmentMissing>;
    /** Returns who is in the segment in one environment. */
    readonly getConfig: (
      ref: typeof SegmentConfigRefSchema.Type
    ) => Effect.Effect<typeof CurrentSegmentConfigSchema.Type, ConfigMissing>;
    readonly saveConfig: (
      input: typeof SegmentConfigRefSchema.Type &
        Pick<typeof CurrentSegmentConfigSchema.Type, "config"> & {
          readonly expectedRevision: number;
        }
    ) => Effect.Effect<
      typeof CurrentSegmentConfigSchema.Type,
      ConfigMissing | SaveRefused
    >;
    /** Returns the newest saved configurations below the revision `before`, newest first. There are at most 20, and fewer if they are large, so a short page is not the end: older ones exist until you have revision 1. */
    readonly history: (
      input: typeof SegmentConfigRefSchema.Type & { readonly before?: number }
    ) => Effect.Effect<
      readonly (typeof SegmentRevisionSchema.Type)[],
      ConfigMissing
    >;
  }
>()("@louver/server/segment/segments") {
  static readonly layer = Layer.effect(
    this,
    Effect.gen(function* () {
      const db = yield* Database;
      const audit = yield* Audit;
      const { uuidV7 } = yield* SecureRandom.SecureRandom;

      const { changeServed, listOfProject, raiseVersions, writeProject } =
        yield* ProjectRows;

      const configs = yield* SegmentConfigs;
      const readOverview = yield* segmentOverviewReader;
      const readUses = yield* segmentUsesReader;
      const { segments } = db.tables;

      const isSegment = ({ projectId, segmentId }: SegmentRef) =>
        and(eq(segments.id, segmentId), eq(segments.projectId, projectId));

      const find = Effect.fnUntraced(function* (ref: SegmentRef) {
        const [segment] = yield* db
          .select()
          .from(segments)
          .where(isSegment(ref));

        return (
          segment ?? (yield* new SegmentNotFound({ segmentId: ref.segmentId }))
        );
      });

      return Segments.of({
        list: Effect.fn("Segments.list")((projectId) =>
          listOfProject(
            projectId,
            db
              .select()
              .from(segments)
              .where(eq(segments.projectId, projectId))
              .orderBy(segments.id)
          )
        ),

        overview: Effect.fn("Segments.overview")((projectId) =>
          Effect.andThen(requireVisible(projectId), readOverview(projectId))
        ),

        get: Effect.fn("Segments.get")(
          (ref) => Effect.andThen(requireVisible(ref.projectId), find(ref)),
          Effect.catchTag("EffectDrizzleQueryError", Effect.die)
        ),

        create: Effect.fn("Segments.create")(({ projectId, ...input }) =>
          writeProject(
            projectId,
            "editor",
            Effect.gen(function* () {
              const uuid = yield* uuidV7();

              const segment = {
                ...input,
                createdAt: yield* DateTime.nowAsDate,
                id: SegmentIdSchema.make(uuid),
                projectId,
                revision: 1,
              };

              yield* db.expectUnique(db.insert(segments).values(segment));

              yield* raiseVersions(projectId);

              yield* audit.record(
                events["segment.created"].make({
                  key: segment.key,
                  segmentId: segment.id,
                  projectId,
                })
              );

              return segment;
            })
          ).pipe(Effect.catchTag("UniqueViolation", () => new KeyTaken()))
        ),

        update: Effect.fn("Segments.update")(
          ({ description, expectedRevision, name, ...ref }) =>
            writeProject(
              ref.projectId,
              "editor",
              Effect.gen(function* () {
                const segment = yield* find(ref);
                const { revision: currentRevision } = segment;

                if (currentRevision !== expectedRevision) {
                  return yield* new RevisionConflict({ currentRevision });
                }

                const changes = {
                  description,
                  name,
                  revision: currentRevision + 1,
                };

                yield* db.update(segments).set(changes).where(isSegment(ref));

                yield* audit.record(
                  events["segment.updated"].make({ ...ref, key: segment.key })
                );

                return { ...segment, ...changes };
              })
            )
        ),

        delete: Effect.fn("Segments.delete")((ref) =>
          writeProject(
            ref.projectId,
            "editor",
            Effect.gen(function* () {
              const { key } = yield* find(ref);
              const usesOf = yield* readUses(ref.projectId);
              const uses = usesOf(key);

              if (uses.length > 0) {
                return yield* new SegmentInUse({ uses });
              }

              yield* db.delete(segments).where(isSegment(ref));

              yield* changeServed(ref.projectId);

              return yield* audit.record(
                events["segment.deleted"].make({ ...ref, key })
              );
            })
          )
        ),

        getConfig: Effect.fn("Segments.getConfig")(
          (ref) =>
            requireVisible(ref.projectId).pipe(
              Effect.andThen(configs.read(ref)),
              Effect.map(Struct.pick(["config", "revision"]))
            ),
          Effect.catchTag("EffectDrizzleQueryError", Effect.die)
        ),

        saveConfig: Effect.fn("Segments.saveConfig")(configs.save),

        history: Effect.fn("Segments.history")(
          (input) =>
            Effect.andThen(
              requireVisible(input.projectId),
              configs.history(input)
            ),
          Effect.catchTag("EffectDrizzleQueryError", Effect.die)
        ),
      });
    })
  ).pipe(
    Layer.provide([
      ProjectRows.layer,
      SecureRandom.layerWebCrypto,
      SegmentConfigs.layer,
    ])
  );
}
