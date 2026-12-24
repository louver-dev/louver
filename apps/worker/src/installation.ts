import * as SqliteClient from "@effect/sql-sqlite-do/SqliteClient";
import { sdkApiLayer } from "@louver/api/sdk/routes";
import { Auth, AuthRoutes } from "@louver/auth/auth";
import { MaxTokenLifetime } from "@louver/auth/max-token-lifetime";
import { Setup } from "@louver/auth/setup";
import { Users } from "@louver/auth/users";
import { layer as databaseLayer } from "@louver/db/durable-object";
import { databaseAudit } from "@louver/server/audit";
import { Members } from "@louver/server/members";
import * as ByteSize from "effect/ByteSize";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as HttpIncomingMessage from "effect/http/HttpIncomingMessage";
import * as HttpRouter from "effect/http/HttpRouter";
import * as HttpServer from "effect/http/HttpServer";
import * as HttpServerResponse from "effect/http/HttpServerResponse";
import * as HttpStatus from "effect/http/HttpStatus";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import { initLoggerLayer, loggerLayer, routerLayer } from "evlog/effect";

import type { Bindings, DurableObjectState } from "./cloudflare.ts";
import { Env } from "./env.ts";
import { Health } from "./http/health.ts";
import { McpRoutes } from "./http/mcp.ts";
import { RpcRoutes } from "./rpc/routes.ts";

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
    Layer.provide([TokenLifetime, databaseAudit]),
    Layer.provide(databaseLayer),
    Layer.provide(SqliteClient.layer({ storage })),
    Layer.provide(routerLayer()),
    Layer.provide(HttpServer.layerServices),
    Layer.provideMerge(Layer.merge(BodyLimit, Logging)),
    Layer.provide(Env.layer(bindings)),
    Layer.tapCause((cause) => Effect.logFatal("Louver cannot start", cause))
  );
