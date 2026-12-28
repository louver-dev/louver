import * as Effect from "effect/Effect";
import * as HttpRouter from "effect/http/HttpRouter";
import * as HttpServerResponse from "effect/http/HttpServerResponse";
import * as Layer from "effect/Layer";
import type * as Rpc from "effect/rpc/Rpc";
import type * as RpcGroup from "effect/rpc/RpcGroup";
import * as RpcSerialization from "effect/rpc/RpcSerialization";
import * as RpcServer from "effect/rpc/RpcServer";

import { HideDefects, asRequest } from "./hide-defects.ts";
import {
  LogFirstChunk,
  LogRpc,
  LogRpcLayer,
  logInvalidRpc,
} from "./log-rpc.ts";
import { AwaitRequestCalls, limitCalls } from "./request-calls.ts";

const maxCalls = 100;

const server = <Rpcs extends Rpc.Any>(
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
    Layer.provide(LogFirstChunk),
    Layer.provide(RpcServer.layerProtocolHttp({ path })),
    Layer.provide(RpcSerialization.layerNdjson),
    Layer.fresh
  );

/** Serves the calls of the group at `path`, at most 100 per request. The log entry of a request contains its calls. The client never sees the details of a defect. */
export const serve = <Rpcs extends Rpc.Any>(
  group: RpcGroup.RpcGroup<Rpcs>,
  path: HttpRouter.PathInput
) =>
  server(group, path).pipe(
    Layer.provide([AwaitRequestCalls, limitCalls(maxCalls)])
  );

const pastEveryProxy = HttpRouter.middleware((response) =>
  Effect.map(
    response,
    HttpServerResponse.setHeaders({
      "cache-control": "no-store",
      "x-accel-buffering": "no",
    })
  )
).layer;

/** Like `serve`, for a group with calls that return a stream. A request has one call, and the client gets each element of a stream immediately. The log entry says how long the first element took. */
export const serveStreams = <Rpcs extends Rpc.Any>(
  group: RpcGroup.RpcGroup<Rpcs>,
  path: HttpRouter.PathInput
) => server(group, path).pipe(Layer.provide([limitCalls(1), pastEveryProxy]));
