import { sdkApiLayer } from "@louver/api/sdk/routes";
import { AuthRoutes } from "@louver/auth/auth";
import { dashboardRoutes } from "@louver/dashboard/routes";
import * as Effect from "effect/Effect";
import * as HttpServer from "effect/http/HttpServer";
import * as Layer from "effect/Layer";

import { RequireAppOrigin } from "#worker/http/app-origin.ts";
import { Compression } from "#worker/http/compression.ts";
import { Health } from "#worker/http/health.ts";
import { McpRoutes } from "#worker/http/mcp.ts";
import { RequestLog } from "#worker/http/request-log.ts";
import { ReadWholeBody } from "#worker/http/unread-body.ts";
import { RpcRoutes } from "#worker/rpc/routes.ts";

import { Env } from "./env.ts";

const Dashboard = Env.pipe(
  Effect.map(({ APP_URL }) =>
    dashboardRoutes({ appUrl: APP_URL, basePath: "" })
  ),
  Layer.unwrap,
  Layer.provide(RequireAppOrigin)
);

/** All routes of an installation. */
export const Installation = Layer.mergeAll(
  AuthRoutes,
  Compression,
  Health,
  McpRoutes,
  RpcRoutes,
  Dashboard,
  sdkApiLayer
).pipe(
  Layer.provide(ReadWholeBody),
  Layer.provide(RequestLog),
  Layer.provide(HttpServer.layerServices)
);
