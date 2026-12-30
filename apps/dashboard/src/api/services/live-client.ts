import { LiveRpcs } from "@louver/rpc/live";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as RpcClient from "effect/rpc/RpcClient";
import * as RpcSerialization from "effect/rpc/RpcSerialization";
import * as UiRpc from "effect/ui/UiRpc";

import { LimitSilence } from "#dashboard/api/answer-limit.ts";
import { FollowSession } from "#dashboard/api/follow-session.ts";
import { loadAndFollow } from "#dashboard/api/load-and-follow.ts";
import { ReadServerErrors, serverAt } from "#dashboard/api/server-errors.ts";

const make = Effect.gen(function* () {
  const client = yield* RpcClient.make(LiveRpcs);

  return yield* loadAndFollow({
    load: (question) => UiRpc.wrap(client["flags.snapshot"](question)),
    watch: (project) => UiRpc.wrapStream(client["flags.watch"](project)),
  });
});

/** Follows changes at `/louver/live`, over one connection for each project. */
export class LiveClient extends Context.Service<
  LiveClient,
  Effect.Success<typeof make>
>()("@louver/dashboard/api/services/live-client/LiveClient") {
  static readonly layer = Layer.effect(this, make).pipe(
    Layer.provide(ReadServerErrors),
    Layer.provide(FollowSession),
    Layer.provide(serverAt("/louver/live")),
    Layer.provide(LimitSilence),
    Layer.provide(RpcSerialization.layerNdjson)
  );
}
