import { SamePageSchema } from "@louver/contracts/flag/list/answer";
import { findUses } from "@louver/contracts/flag/list/find-uses";
import { SegmentUsesSchema } from "@louver/contracts/flag/list/segment-uses";
import type { UsesQuestionSchema } from "@louver/contracts/flag/list/segment-uses";
import type { ProjectId } from "@louver/contracts/id";
import type { ProjectNotFound } from "@louver/contracts/project/project";
import type { SegmentOverviewSchema } from "@louver/contracts/segment/overview";
import { SegmentNotFound } from "@louver/contracts/segment/segment";
import { Database } from "@louver/db/database";
import * as Arr from "effect/Array";
import * as Cache from "effect/Cache";
import * as Context from "effect/Context";
import * as Digest from "effect/crypto/Digest";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import { requireVisible } from "#server/project/access.ts";
import { segmentOverviewReader } from "#server/segment/overview.ts";
import { SegmentOverviews } from "#server/segment/overviews.ts";
import { digestMaker } from "#server/watch/digest.ts";
import { projectVersionReader } from "#server/watch/project-version.ts";
import { shareReads } from "#server/watch/share-reads.ts";

import { flagOverviewReader } from "./overview.ts";
import type { FlagOverview } from "./overview.ts";
import { FlagOverviews } from "./overviews.ts";

type Question = typeof UsesQuestionSchema.Type;

interface ProjectState {
  readonly flags: readonly FlagOverview[];
  readonly segments: readonly (typeof SegmentOverviewSchema.Type)[];
  readonly version: string;
}

const PlacesSchema = SegmentUsesSchema.fields.places;

const rememberedProjects = 32;

/** Says which flags use a segment. */
export class SegmentUses extends Context.Service<
  SegmentUses,
  {
    /** The flags whose current rules use the segment, the oldest first. Pass the digest of the answer that you have as `known`, and you get `Same` if it is still right. Fails with `ProjectNotFound` if the caller has no role in the project. */
    readonly find: (
      question: Question & { readonly known?: string }
    ) => Effect.Effect<
      typeof SamePageSchema.Type | typeof SegmentUsesSchema.Type,
      ProjectNotFound | SegmentNotFound
    >;
  }
>()("@louver/server/flag/segment-uses/SegmentUses") {
  static readonly layer = Layer.effect(
    this,
    Effect.gen(function* () {
      const digestOf = yield* digestMaker;
      const digestOfPlaces = digestOf(PlacesSchema);
      const flags = yield* FlagOverviews;
      const segments = yield* SegmentOverviews;
      const { snapshot } = yield* Database;
      const readFlags = yield* flagOverviewReader;
      const readSegments = yield* segmentOverviewReader;
      const versionOf = yield* projectVersionReader;

      const readTogether = Effect.fnUntraced(function* (projectId: ProjectId) {
        const version = yield* versionOf(projectId);
        const ofSegments = yield* readSegments(projectId);
        const ofFlags = yield* readFlags(projectId);

        return { flags: ofFlags.items, segments: ofSegments.items, version };
      }, snapshot);

      const readBoth = Effect.fnUntraced(function* (projectId: ProjectId) {
        const ofSegments = yield* segments.latest(projectId);
        const ofFlags = yield* flags.latest(projectId);
        const version = yield* versionOf(projectId);

        return ofSegments.version === version && ofFlags.version === version
          ? {
              flags: ofFlags.overview.items,
              segments: ofSegments.overview.items,
              version,
            }
          : yield* readTogether(projectId);
      });

      const remembered = yield* Cache.make({
        capacity: rememberedProjects,
        lookup: (projectId: ProjectId) => shareReads(readBoth(projectId)),
      });

      return SegmentUses.of({
        find: Effect.fn("SegmentUses.find")(function* ({ known, ...question }) {
          const { projectId, segmentId } = question;

          yield* requireVisible(projectId);

          const { latest } = yield* Cache.get(remembered, projectId);

          const state: ProjectState = yield* latest.pipe(
            Effect.catchTag("EffectDrizzleQueryError", Effect.die)
          );

          const segment = yield* Arr.findFirst(
            state.segments,
            ({ id }) => id === segmentId
          ).pipe(Effect.fromOption(() => new SegmentNotFound({ segmentId })));

          const places = findUses(segment, state.flags, question);
          const digest = yield* digestOfPlaces(places);

          return digest === known
            ? SamePageSchema.make({ version: state.version })
            : SegmentUsesSchema.make({
                digest,
                places,
                version: state.version,
              });
        }),
      });
    })
  ).pipe(
    Layer.provide([
      Digest.layerWebCrypto,
      FlagOverviews.layer,
      SegmentOverviews.layer,
    ])
  );
}
