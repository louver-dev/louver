import { AuthenticatedLayer, UserHandlers } from "@louver/auth/rpc";
import { AppRpcs } from "@louver/rpc/app";
import { LiveRpcs } from "@louver/rpc/live";
import { LiveHandlers, ManagementHandlers } from "@louver/server/rpc";
import * as Effect from "effect/Effect";
import * as HttpRouter from "effect/http/HttpRouter";
import * as HttpServerRequest from "effect/http/HttpServerRequest";
import * as HttpServerResponse from "effect/http/HttpServerResponse";
import * as HttpStatus from "effect/http/HttpStatus";
import * as Layer from "effect/Layer";

import { Env } from "../env.ts";
import { serve, serveStreams } from "./serve.ts";

const RequireAppOrigin = HttpRouter.middleware(
  Effect.map(Env, ({ APP_URL }) => {
    const { origin: appOrigin } = new URL(APP_URL);

    return (handler) =>
      Effect.flatMap(HttpServerRequest.HttpServerRequest, ({ headers }) =>
        (headers["origin"] ?? appOrigin) === appOrigin
          ? handler
          : Effect.succeed(
              HttpServerResponse.empty({
                status: HttpStatus.fromLiteral("Forbidden"),
              })
            )
      );
  })
).layer;

/** Serves `AppRpcs` at `/louver/rpc`, and `LiveRpcs` at `/louver/live`. */
export const RpcRoutes = Layer.merge(
  serve(AppRpcs, "/louver/rpc"),
  serveStreams(LiveRpcs, "/louver/live")
).pipe(
  Layer.provide([
    AuthenticatedLayer,
    LiveHandlers,
    ManagementHandlers,
    RequireAppOrigin,
    UserHandlers,
  ])
);
