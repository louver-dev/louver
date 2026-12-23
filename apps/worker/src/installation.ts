import * as SqliteClient from "@effect/sql-sqlite-do/SqliteClient";
import { Auth, AuthRoutes } from "@louver/auth/auth";
import { Users } from "@louver/auth/users";
import { layer as databaseLayer } from "@louver/db/durable-object";
import { databaseAudit } from "@louver/server/audit";
import { Members } from "@louver/server/members";
import { sdkApiLayer } from "@louver/server/sdk-api";
import { ByteSize, Effect, Layer, Option } from "effect";
import {
  HttpIncomingMessage,
  HttpRouter,
  HttpServer,
  HttpServerResponse,
  HttpStatus,
} from "effect/http";
import { initLoggerLayer, loggerLayer, routerLayer } from "evlog/effect";

import type { Bindings, DurableObjectState } from "#worker/cloudflare.ts";
import { Env } from "#worker/env.ts";
import { Health } from "#worker/http/health.ts";
import { McpRoutes } from "#worker/http/mcp.ts";
import { RpcRoutes } from "#worker/rpc/routes.ts";

const AuthLayer = Layer.unwrap(
  Effect.map(Env, ({ APP_URL, AUTH_SECRET, CLIENT_IP_HEADER }) =>
    Auth.layer({
      baseUrl: APP_URL,
      secret: AUTH_SECRET,
      ...Option.match(CLIENT_IP_HEADER, {
        onNone: () => ({}),
        onSome: (clientIpHeader) => ({ clientIpHeader }),
      }),
    })
  )
);

const Logging = Layer.unwrap(
  Effect.map(Env, ({ APP_ENV }) =>
    Layer.merge(
      initLoggerLayer({
        env: { environment: APP_ENV, service: "louver" },
        pretty: APP_ENV === "development",
      }),
      loggerLayer()
    )
  )
);

const NotFound = HttpRouter.add(
  "*",
  "/*",
  HttpServerResponse.empty({ status: HttpStatus.fromLiteral("NotFound") })
);

const BodyLimit = Layer.succeed(
  HttpIncomingMessage.MaxBodySize,
  ByteSize.mebibytes(1)
);

/** All routes of an installation. They store their data in one Durable Object. */
export const installation = (
  storage: DurableObjectState["storage"],
  bindings: Bindings
) =>
  Layer.mergeAll(
    AuthRoutes,
    Health,
    McpRoutes,
    NotFound,
    RpcRoutes,
    sdkApiLayer
  ).pipe(
    Layer.provide([AuthLayer, Members.layer, Users.layer]),
    Layer.provide(databaseAudit),
    Layer.provide(databaseLayer),
    Layer.provide(SqliteClient.layer({ storage })),
    Layer.provide(routerLayer()),
    Layer.provide(HttpServer.layerServices),
    Layer.provideMerge(Layer.merge(BodyLimit, Logging)),
    Layer.provide(Env.layer(bindings)),
    Layer.tapCause((cause) => Effect.logFatal("Louver cannot start", cause))
  );
