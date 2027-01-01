import type { ProjectId } from "@louver/contracts/id";
import { LiveRpcs } from "@louver/rpc/live";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as RpcClient from "effect/rpc/RpcClient";
import * as RpcSerialization from "effect/rpc/RpcSerialization";
import * as UiRpc from "effect/ui/UiRpc";

import { LimitSilence } from "#dashboard/api/answer-limit.ts";
import { FollowSession } from "#dashboard/api/follow-session.ts";
import { followVersion } from "#dashboard/api/follow-version.ts";
import { ServerErrorNews } from "#dashboard/api/server-error-news.ts";
import { ReadServerErrors, serverAt } from "#dashboard/api/server-errors.ts";

const make = Effect.gen(function* () {
  const client = yield* RpcClient.make(LiveRpcs);

  return {
    followVersion: (project: { readonly projectId: ProjectId }) =>
      client["live.watch"](project).pipe(UiRpc.wrapStream, followVersion),
  };
});

const Unreported = Layer.sync(ServerErrorNews, ServerErrorNews.defaultValue);

/** Follows the versions of projects at `/louver/live`, over one connection for each project. It does not report a server error, because the connection starts again by itself. */
export class LiveClient extends Context.Service<
  LiveClient,
  Effect.Success<typeof make>
>()("@louver/dashboard/api/services/live-client/LiveClient") {
  static readonly layer = Layer.effect(this, make).pipe(
    Layer.provide(ReadServerErrors),
    Layer.provide(FollowSession),
    Layer.provide(serverAt("/louver/live")),
    Layer.provide(LimitSilence),
    Layer.provide(RpcSerialization.layerNdjson),
    Layer.provide(Unreported)
  );
}
