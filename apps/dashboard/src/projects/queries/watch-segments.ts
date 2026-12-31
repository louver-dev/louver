import { applySegmentsEvent } from "@louver/contracts/flag/live";
import { ListedSegmentSchema } from "@louver/contracts/segment/listed";
import * as Query from "effect/ui/Query";

import { followPart, liveQuery } from "#dashboard/api/live-query.ts";

/**
 * The segments of a project with their size in each environment and the flags that use them. It stays
 * current by itself, as `WatchFlags` does, over the same connection. Read them with `liveItems`.
 */
export class WatchSegments extends Query.StreamService<WatchSegments>()(
  "segments/WatchSegments",
  liveQuery(ListedSegmentSchema)
) {
  static readonly layer = this.toLayer(
    followPart({
      apply: applySegmentsEvent,
      part: "segments",
      peek: (project) => this.peek(project),
    })
  );
}
