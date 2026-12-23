import * as Effect from "effect/Effect";
import type * as HttpRouter from "effect/http/HttpRouter";
import * as Layer from "effect/Layer";
import type * as Rpc from "effect/rpc/Rpc";
import type * as RpcGroup from "effect/rpc/RpcGroup";
import * as RpcSerialization from "effect/rpc/RpcSerialization";
import * as RpcServer from "effect/rpc/RpcServer";

import { asRequest, HideDefects } from "#worker/rpc/hide-defects.ts";
import { LogRpc, LogRpcLayer, logInvalidRpc } from "#worker/rpc/log-rpc.ts";
import { AwaitRequestCalls } from "#worker/rpc/request-calls.ts";

/** Serves the calls of the group at `path`. The log entry of a request contains its calls. The client never sees the details of a defect. */
export const serve = <Rpcs extends Rpc.Any>(
  group: RpcGroup.RpcGroup<Rpcs>,
  path: HttpRouter.PathInput
) =>
  RpcServer.make(group.middleware(LogRpc), {
    disableFatalDefects: true,
    onInvalidRequest: logInvalidRpc,
    onRequest: asRequest,
  }).pipe(
    Effect.forkScoped,
    Layer.effectDiscard,
    Layer.provide([HideDefects, LogRpcLayer]),
    Layer.provide(RpcServer.layerProtocolHttp({ path })),
    Layer.provide([AwaitRequestCalls, RpcSerialization.layerNdjson])
  );
