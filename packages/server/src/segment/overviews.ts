import type { ProjectId } from "@louver/contracts/id";
import type { ListedSegmentSchema } from "@louver/contracts/segment/listed";
import { SegmentOverviewSchema } from "@louver/contracts/segment/overview";
import * as Arr from "effect/Array";
import * as Context from "effect/Context";
import * as Digest from "effect/crypto/Digest";
import * as Effect from "effect/Effect";
import * as Fn from "effect/Function";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";

import { rememberItems } from "#server/watch/remember-items.ts";
import type { ItemMemory, Overview } from "#server/watch/remember-items.ts";

import { segmentOverviewReader } from "./overview.ts";

export type SegmentOverview = typeof SegmentOverviewSchema.Type;

type ListedSegment = typeof ListedSegmentSchema.Type;

const make = Effect.gen(function* () {
  return yield* rememberItems({
    item: SegmentOverviewSchema,
    read: yield* segmentOverviewReader,
  });
});

/** The segments of the projects that people look at. Everything that reads them shares this memory. It does not check the role of the caller. */
export class SegmentOverviews extends Context.Service<
  SegmentOverviews,
  Effect.Success<typeof make>
>()("@louver/server/segment/overviews/SegmentOverviews") {
  static readonly layer = Layer.effect(this, make).pipe(
    Layer.provide(Digest.layerWebCrypto)
  );
}

/** A segment with only the number of the flags that use it. */
export const listedSegment = Fn.memoize(
  ({ environments, uses, ...segment }: SegmentOverview) => {
    const byEnvironment = Map.groupBy(
      uses,
      ({ environmentId }) => environmentId
    );

    return {
      ...segment,
      environments: Arr.map(environments, (environment) => ({
        ...environment,
        uses: byEnvironment.get(environment.environmentId)?.length ?? 0,
      })),
    } satisfies ListedSegment;
  }
);

const listed = Fn.memoize(
  ({ items, version }: Overview<SegmentOverview>) =>
    ({
      items: Arr.map(items, (segment) => listedSegment(segment)),
      version,
    }) satisfies Overview<ListedSegment>
);

/** The same memory, with only the number of the flags that use a segment. */
export const listedSegments = Effect.map(
  SegmentOverviews,
  ({ latest, withVersion }) =>
    ({
      latest: (projectId: ProjectId) =>
        Effect.map(latest(projectId), ({ overview, version }) => ({
          overview: listed(overview),
          version,
        })),
      withVersion: (projectId: ProjectId, version: string) =>
        Effect.map(
          withVersion(projectId, version),
          Option.map((overview) => listed(overview))
        ),
    }) satisfies ItemMemory<ListedSegment, unknown>
);
