import type {
  CurrentConfigSchema,
  FlagConfigRefSchema,
} from "@louver/contracts/flag/config";
import type { SegmentOverviewSchema } from "@louver/contracts/segment/overview";
import * as Arr from "effect/Array";

import { revisionIn } from "../../domain/revision-in.ts";
import { segmentsIn } from "../../flag-config/check-fields.ts";
import { GetSegmentConfigs } from "../../projects/queries/get-segment-configs.ts";

/** The segments that the saved rules ask for, each with its revision in the environment. */
export const usedSegments = ({
  current,
  place: { environmentId },
  segments,
}: {
  readonly current: typeof CurrentConfigSchema.Type;
  readonly place: typeof FlagConfigRefSchema.Type;
  readonly segments: readonly (typeof SegmentOverviewSchema.Type)[];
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
