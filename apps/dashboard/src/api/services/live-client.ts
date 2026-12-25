import type { LiveFlagsSchema } from "@louver/contracts/flag/live";
import type { ProjectId } from "@louver/contracts/id";
import type { ProjectNotFound } from "@louver/contracts/project/project";
import type { Unauthorized } from "@louver/contracts/user/unauthorized";
import { LiveRpcs } from "@louver/rpc/live";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as RpcClient from "effect/rpc/RpcClient";
import * as RpcSerialization from "effect/rpc/RpcSerialization";
import type * as Stream from "effect/Stream";
import * as UiRpc from "effect/ui/UiRpc";

import { FollowSession } from "../follow-session.ts";
import { ReadServerErrors } from "../server-errors.ts";

/** Follows changes at `/louver/live`. Each stream holds one connection for as long as it runs. */
export class LiveClient extends Context.Service<
  LiveClient,
  {
    readonly watchFlags: (project: {
      readonly projectId: ProjectId;
    }) => Stream.Stream<
      typeof LiveFlagsSchema.Type,
      ProjectNotFound | UiRpc.UiRpcError | Unauthorized
    >;
  }
>()("@louver/dashboard/api/services/live-client/LiveClient") {
  static readonly layer = RpcClient.make(LiveRpcs).pipe(
    Effect.map((client) => ({
      watchFlags: (project: { readonly projectId: ProjectId }) =>
        UiRpc.wrapStream(client["flags.watch"](project)),
    })),
    Layer.effect(this),
    Layer.provide(ReadServerErrors),
    Layer.provide(FollowSession),
    Layer.provide(RpcClient.layerProtocolHttp({ url: "/louver/live" })),
    Layer.provide(RpcSerialization.layerNdjson)
  );
}
