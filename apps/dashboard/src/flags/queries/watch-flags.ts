import { applyLiveEvent } from "@louver/contracts/flag/live";
import { FlagOverviewSchema } from "@louver/contracts/flag/overview";
import { LiveRpcs } from "@louver/rpc/live";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Fn from "effect/Function";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import * as Query from "effect/ui/Query";
import * as UiRpc from "effect/ui/UiRpc";

import { keepConnected } from "../../api/keep-connected.ts";
import { LiveClient } from "../../api/services/live-client.ts";
import type { Flags } from "../../domain/live-flags.ts";

const { args, error } = UiRpc.schemas({ group: LiveRpcs, tag: "flags.watch" });

const noFlags: () => Flags = Arr.empty;

/**
 * All flags of a project with their state in each environment. It stays current by itself.
 *
 * While the connection is lost, the result keeps the last flags and has `waiting: true`. It fails
 * if the first connection fails, or if the session or the project is gone.
 */
export class WatchFlags extends Query.StreamService<WatchFlags>()(
  "flags/WatchFlags",
  {
    error,
    args: args.fields,
    success: Schema.Array(FlagOverviewSchema),
  }
) {
  static readonly layer = this.toLayer(
    Effect.map(LiveClient, (client) =>
      Fn.flow(
        client.watchFlags,
        keepConnected,
        Stream.mapAccum(noFlags, (known, event) => {
          const flags = applyLiveEvent(known, event);

          return [flags, [flags]];
        })
      )
    )
  );
}
