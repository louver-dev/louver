import type {
  CurrentConfigSchema,
  FlagConfigRefSchema,
} from "@louver/contracts/flag/config";
import { segmentsIn } from "@louver/contracts/ruleset/flag";
import type { RuleSegmentSchema } from "@louver/contracts/segment/by-key";
import * as Arr from "effect/Array";

import { GetSegmentConfigs } from "#dashboard/projects/queries/segments/get-segment-configs.ts";

/** The segments that the saved rules ask for, each with its revision in the environment. */
export const usedSegments = ({
  current,
  segments,
}: {
  readonly current: typeof CurrentConfigSchema.Type;
  readonly segments: readonly (typeof RuleSegmentSchema.Type)[];
}) => {
  const used = segmentsIn(current.config);

  return Arr.flatMap(segments, ({ id, key, revision }) =>
    Arr.contains(used, key) ? [{ revision, segmentId: id }] : []
  );
};

/** Loads who belongs to the segments that the saved rules ask for. All parts of the page share one answer. */
export const usedSegmentConfigs = {
  args: ({
    props,
  }: {
    readonly props: Parameters<typeof usedSegments>[0] & {
      readonly place: typeof FlagConfigRefSchema.Type;
    };
  }) => {
    const { environmentId, projectId } = props.place;
    const segments = usedSegments(props);

    return Arr.isReadonlyArrayEmpty(segments)
      ? undefined
      : { environmentId, projectId, segments };
  },
  query: GetSegmentConfigs,
};
