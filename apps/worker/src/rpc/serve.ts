import { Effect, Layer } from "effect";
import type { HttpRouter } from "effect/http";
import type { Rpc, RpcGroup } from "effect/rpc";
import { RpcSerialization, RpcServer } from "effect/rpc";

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
