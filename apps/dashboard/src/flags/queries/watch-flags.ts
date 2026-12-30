import { applyLiveEvent } from "@louver/contracts/flag/live";
import { FlagOverviewSchema } from "@louver/contracts/flag/overview";
import * as Query from "effect/ui/Query";

import { followPart, liveQuery } from "#dashboard/api/live-query.ts";

/**
 * All flags of a project with their state in each environment. It stays current by itself. Read them
 * with `liveItems`.
 *
 * While the connection is lost or all flags load again, the result keeps the last flags and has
 * `waiting: true`. It fails if the first load fails, or if the session or the project is gone.
 */
export class WatchFlags extends Query.StreamService<WatchFlags>()(
  "flags/WatchFlags",
  liveQuery(FlagOverviewSchema)
) {
  static readonly layer = this.toLayer(
    followPart({
      apply: applyLiveEvent,
      part: "flags",
      peek: (project) => this.peek(project),
    })
  );
}
