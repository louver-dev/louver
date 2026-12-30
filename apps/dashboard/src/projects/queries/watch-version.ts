import { LiveRpcs } from "@louver/rpc/live";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as Query from "effect/ui/Query";
import * as UiRpc from "effect/ui/UiRpc";

import { LiveClient } from "#dashboard/api/services/live-client.ts";

const { args, error } = UiRpc.schemas({
  group: LiveRpcs,
  tag: "flags.watch",
});

/**
 * The version of a project, which is another one after every change. It is missing until the
 * connection is there for the first time. While the connection is lost, the result keeps the last
 * version and has `waiting: true`. It fails if the session or the project is gone. `KeptCurrent`
 * compares it with what a page shows.
 */
export class WatchVersion extends Query.StreamService<WatchVersion>()(
  "projects/WatchVersion",
  {
    error,
    args: { projectId: args.fields.projectId },
    idleTimeToLive: "10 seconds",
    server: false,
    success: Schema.Struct({ version: Schema.optional(Schema.String) }),
  }
) {
  static readonly layer = this.toLayer(
    Effect.map(
      LiveClient,
      ({ followVersion }) =>
        ({ projectId }) =>
          followVersion(projectId)
    )
  );
}
