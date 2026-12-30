import * as SqliteClient from "@effect/sql-sqlite-do/SqliteClient";
import { sdkApiLayer } from "@louver/api/sdk/routes";
import { auditWithNames } from "@louver/auth/audit";
import { Auth, AuthRoutes } from "@louver/auth/auth";
import { MaxTokenLifetime } from "@louver/auth/max-token-lifetime";
import { Setup } from "@louver/auth/setup";
import { Users } from "@louver/auth/users";
import { dashboardRoutes } from "@louver/dashboard/routes";
import { layer as databaseLayer } from "@louver/db/durable-object";
import { Members } from "@louver/server/members";
import * as ByteSize from "effect/ByteSize";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as HttpIncomingMessage from "effect/http/HttpIncomingMessage";
import * as HttpServer from "effect/http/HttpServer";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import { initLoggerLayer, loggerLayer, routerLayer } from "evlog/effect";

import { RequireAppOrigin } from "#worker/http/app-origin.ts";
import { Compression } from "#worker/http/compression.ts";
import { Health } from "#worker/http/health.ts";
import { McpRoutes } from "#worker/http/mcp.ts";
import { RpcRoutes } from "#worker/rpc/routes.ts";

import { Env } from "./env.ts";
import type { Bindings } from "./env.ts";
import { SharedTurns } from "./shared-turns.ts";

const AuthLayer = Env.pipe(
  Effect.map(({ APP_URL, AUTH_SECRET, CLIENT_IP_HEADER }) =>
    Layer.merge(
      Auth.layer({
        baseUrl: APP_URL,
        secret: AUTH_SECRET,
        ...Option.match(CLIENT_IP_HEADER, {
          onNone: () => ({}),
          onSome: (clientIpHeader) => ({ clientIpHeader }),
        }),
      }),
      Setup.layer(AUTH_SECRET)
    )
  ),
  Layer.unwrap
);

const TokenLifetime = Env.pipe(
  Effect.map(({ MAX_TOKEN_DAYS }) => Option.map(MAX_TOKEN_DAYS, Duration.days)),
  Layer.effect(MaxTokenLifetime)
);

const Logging = Env.pipe(
  Effect.map(({ APP_ENV }) =>
    Layer.merge(
      initLoggerLayer({
        env: { environment: APP_ENV, service: "louver" },
        pretty: APP_ENV === "development",
      }),
      loggerLayer()
    )
  ),
  Layer.unwrap
);

const BodyLimit = Layer.succeed(
  HttpIncomingMessage.MaxBodySize,
  ByteSize.mebibytes(1)
);

const Dashboard = Env.pipe(
  Effect.map(({ APP_URL }) =>
    dashboardRoutes({ appUrl: APP_URL, basePath: "" })
  ),
  Layer.unwrap,
  Layer.provide(RequireAppOrigin)
);

/** All routes of an installation. They store their data in one Durable Object. */
export const installation = (
  storage: DurableObjectStorage,
  bindings: Bindings
) =>
  Layer.mergeAll(
    AuthRoutes,
    Compression,
    Health,
    McpRoutes,
    RpcRoutes,
    Dashboard,
    sdkApiLayer
  ).pipe(
    Layer.provide([AuthLayer, Members.layer, Users.layer]),
    Layer.provide([TokenLifetime, auditWithNames]),
    Layer.provide(databaseLayer),
    Layer.provide(SqliteClient.layer({ storage })),
    Layer.provide(routerLayer()),
    Layer.provide(HttpServer.layerServices),
    Layer.provideMerge(Layer.mergeAll(BodyLimit, Logging, SharedTurns)),
    Layer.provide(Env.layer(bindings)),
    Layer.tapCause((cause) => Effect.logFatal("Louver cannot start", cause))
  );
