import { AppRpcs } from "@louver/rpc/app";
import * as Context from "effect/Context";
import * as Layer from "effect/Layer";
import * as RpcClient from "effect/rpc/RpcClient";
import type * as RpcClientError from "effect/rpc/RpcClientError";
import * as RpcSerialization from "effect/rpc/RpcSerialization";

import { LimitCalls } from "#dashboard/api/answer-limit.ts";
import { FollowSession } from "#dashboard/api/follow-session.ts";
import { ReadServerErrors, serverAt } from "#dashboard/api/server-errors.ts";

/** Calls the server at `/louver/rpc`, from the browser and from a page that renders on the server. */
export class LouverClient extends Context.Service<
  LouverClient,
  RpcClient.FromGroup<typeof AppRpcs, RpcClientError.RpcClientError>
>()("@louver/dashboard/api/services/louver-client/LouverClient") {
  static readonly layer = AppRpcs.pipe(
    RpcClient.make,
    Layer.effect(this),
    Layer.provide(ReadServerErrors),
    Layer.provide(FollowSession),
    Layer.provide(LimitCalls),
    Layer.provide(serverAt("/louver/rpc")),
    Layer.provide(RpcSerialization.layerNdjson)
  );
}
