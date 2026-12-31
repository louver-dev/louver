import { applySegmentsEvent } from "@louver/contracts/flag/live";
import { ListedSegmentSchema } from "@louver/contracts/segment/listed";
import * as Query from "effect/ui/Query";

import { followPart, liveQuery } from "#dashboard/api/live-query.ts";

/**
 * The segments of a project with their size in each environment and how many flags use them there. It
 * stays current by itself, over the same connection as `WatchVersion`. Read them with `liveItems`.
 *
 * While the connection is lost or all segments load again, the result keeps the last segments and has
 * `waiting: true`. It fails if the first load fails, or if the session or the project is gone.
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
