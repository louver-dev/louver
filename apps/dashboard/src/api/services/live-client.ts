import { LiveRpcs } from "@louver/rpc/live";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as RpcClient from "effect/rpc/RpcClient";
import * as RpcSerialization from "effect/rpc/RpcSerialization";
import * as UiRpc from "effect/ui/UiRpc";

import { FollowSession } from "../follow-session.ts";
import { ReadServerErrors } from "../server-errors.ts";
import { shareConnections } from "../share-connections.ts";

const make = Effect.gen(function* () {
  const client = yield* RpcClient.make(LiveRpcs);

  return {
    follow: yield* shareConnections((project) =>
      UiRpc.wrapStream(client["flags.watch"](project))
    ),
  };
});

/** Follows changes at `/louver/live`, over one connection for each project. */
export class LiveClient extends Context.Service<
  LiveClient,
  Effect.Success<typeof make>
>()("@louver/dashboard/api/services/live-client/LiveClient") {
  static readonly layer = Layer.effect(this, make).pipe(
    Layer.provide(ReadServerErrors),
    Layer.provide(FollowSession),
    Layer.provide(RpcClient.layerProtocolHttp({ url: "/louver/live" })),
    Layer.provide(RpcSerialization.layerNdjson)
  );
}
