import { EnvironmentIdSchema, ProjectIdSchema } from "@louver/contracts/id";
import { SegmentIdSchema } from "@louver/contracts/segment/id";
import { ManagementRpcs } from "@louver/rpc/management";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as Query from "effect/ui/Query";
import * as UiRpc from "effect/ui/UiRpc";

import { LouverClient } from "#dashboard/api/services/louver-client.ts";

const { error, success } = UiRpc.schemas({
  group: ManagementRpcs,
  tag: "segments.getConfig",
});

/** Segments, each with the `revision` that `SegmentsByKey` knows in an environment. */
export const SegmentVersionsSchema = Schema.Array(
  Schema.Struct({ revision: Schema.Natural, segmentId: SegmentIdSchema })
);

/**
 * Who belongs to each of these segments in an environment. Pass the `revision` that `SegmentsByKey`
 * knows, so that a change of somebody else loads by itself.
 */
export class GetSegmentConfigs extends Query.Service<GetSegmentConfigs>()(
  "segments/GetSegmentConfigs",
  {
    error,
    args: {
      environmentId: EnvironmentIdSchema,
      projectId: ProjectIdSchema,
      segments: SegmentVersionsSchema,
    },
    staleTime: "1 minute",
    success: Schema.Array(
      Schema.Struct({ current: success, segmentId: SegmentIdSchema })
    ),
  }
) {
  static readonly layer = this.toLayer(
    Effect.map(
      LouverClient,
      (client) =>
        ({ environmentId, projectId, segments }) =>
          Effect.forEach(
            segments,
            ({ segmentId }) =>
              UiRpc.wrap(
                client["segments.getConfig"]({
                  environmentId,
                  projectId,
                  segmentId,
                })
              ).pipe(Effect.map((current) => ({ current, segmentId }))),
            { concurrency: 4 }
          )
    )
  );
}
