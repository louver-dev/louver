import type { ProjectNotFound } from "@louver/contracts/project/project";
import type { ListedSegmentSchema } from "@louver/contracts/segment/listed";
import type { SegmentOverviewSchema } from "@louver/contracts/segment/overview";
import * as Arr from "effect/Array";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Fn from "effect/Function";
import * as Layer from "effect/Layer";

import { rememberItems } from "#server/watch/remember-items.ts";
import type { ItemMemory } from "#server/watch/remember-items.ts";

import { segmentOverviewReader } from "./overview.ts";

export type SegmentOverview = typeof SegmentOverviewSchema.Type;

type ListedSegment = typeof ListedSegmentSchema.Type;

/** The segments of the projects that people look at. Everything that reads them shares this memory. It does not check the role of the caller. */
export class SegmentOverviews extends Context.Service<
  SegmentOverviews,
  ItemMemory<SegmentOverview, ProjectNotFound>
>()("@louver/server/segment/overviews/SegmentOverviews") {
  static readonly layer = Layer.effect(
    this,
    segmentOverviewReader.pipe(Effect.flatMap((read) => rememberItems(read)))
  );
}

/** The ids of the people that the overview of a segment mentions: the last person who changed it in each environment. */
export const peopleInSegment = ({
  environments,
}: Pick<SegmentOverview, "environments">) =>
  Arr.map(environments, ({ lastChange }) => lastChange?.actorId);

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
