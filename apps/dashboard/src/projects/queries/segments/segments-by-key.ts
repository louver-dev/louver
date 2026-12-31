import { KeySchema } from "@louver/contracts/key";
import {
  SegmentsByKeySchema,
  SegmentsQuestionSchema,
  mostKeys,
} from "@louver/contracts/segment/by-key";
import { ManagementRpcs } from "@louver/rpc/management";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as Query from "effect/ui/Query";
import * as UiRpc from "effect/ui/UiRpc";

import { LouverClient } from "#dashboard/api/services/louver-client.ts";

import { GetSegment } from "./get-segment.ts";
import { ListSegments } from "./list-segments.ts";

const { error } = UiRpc.schemas({
  group: ManagementRpcs,
  tag: "segments.byKeys",
});

const { environmentId, projectId } = SegmentsQuestionSchema.fields;

const KeysSchema = Schema.Array(KeySchema);

/**
 * The segments that the rules of a flag ask for, with their names and revisions in an environment.
 * The answer has the `keys` of its question: one of them without a segment belongs to no segment any
 * more, and any other key is not answered yet. `KeptCurrent` says when to load it again.
 */
export class SegmentsByKey extends Query.Service<SegmentsByKey>()(
  "segments/SegmentsByKey",
  {
    error,
    args: { environmentId, projectId, keys: KeysSchema },
    staleTime: "1 minute",
    success: Schema.Struct({ ...SegmentsByKeySchema.fields, keys: KeysSchema }),
  }
) {
  static readonly layer = this.toLayer(
    Effect.map(LouverClient, (client) => ({ keys: asked, ...place }) => {
      const [first = asked, ...others] = Arr.chunksOf(asked, mostKeys);

      const ask = (group: typeof asked) =>
        UiRpc.wrap(client["segments.byKeys"]({ ...place, keys: group }));

      return Effect.gen(function* () {
        const start = yield* ask(first);

        const rest = yield* Effect.forEach(others, ask, { concurrency: 1 });

        return {
          ...start,
          keys: asked,
          segments: Arr.flatMap([start, ...rest], ({ segments }) => segments),
        };
      });
    })
  );
}

/** Everything that shows segments, for the `invalidates` of a command that changes one. */
export const staleSegments = () => [GetSegment, ListSegments, SegmentsByKey];
