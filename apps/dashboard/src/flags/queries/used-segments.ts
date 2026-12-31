import type {
  CurrentConfigSchema,
  FlagConfigRefSchema,
} from "@louver/contracts/flag/config";
import { segmentsIn } from "@louver/contracts/ruleset/flag";
import type { ListedSegmentSchema } from "@louver/contracts/segment/listed";
import * as Arr from "effect/Array";

import { revisionIn } from "#dashboard/domain/revision-in.ts";
import { GetSegmentConfigs } from "#dashboard/projects/queries/segments/get-segment-configs.ts";

/** The segments that the saved rules ask for, each with its revision in the environment. */
export const usedSegments = ({
  current,
  place: { environmentId },
  segments,
}: {
  readonly current: typeof CurrentConfigSchema.Type;
  readonly place: typeof FlagConfigRefSchema.Type;
  readonly segments: readonly (typeof ListedSegmentSchema.Type)[];
}) => {
  const used = segmentsIn(current.config);

  return Arr.flatMap(segments, (segment) =>
    Arr.contains(used, segment.key)
      ? [
          {
            revision: revisionIn(segment, environmentId),
            segmentId: segment.id,
          },
        ]
      : []
  );
};

/** Loads who belongs to the segments that the saved rules ask for. All parts of the page share one answer. */
export const usedSegmentConfigs = {
  args: ({ props }: { readonly props: Parameters<typeof usedSegments>[0] }) => {
    const { environmentId, projectId } = props.place;
    const segments = usedSegments(props);

    return Arr.isReadonlyArrayEmpty(segments)
      ? undefined
      : { environmentId, projectId, segments };
  },
  query: GetSegmentConfigs,
};
