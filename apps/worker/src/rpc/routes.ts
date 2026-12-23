import { AuthenticatedLayer, UserHandlers } from "@louver/auth/rpc";
import { AppRpcs } from "@louver/rpc/app";
import { ManagementHandlers } from "@louver/server/rpc";
import * as Effect from "effect/Effect";
import * as HttpRouter from "effect/http/HttpRouter";
import * as HttpServerRequest from "effect/http/HttpServerRequest";
import * as HttpServerResponse from "effect/http/HttpServerResponse";
import * as HttpStatus from "effect/http/HttpStatus";
import * as Layer from "effect/Layer";

import { Env } from "#worker/env.ts";
import { serve } from "#worker/rpc/serve.ts";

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

/** Serves `AppRpcs` at `/louver/rpc`. */
export const RpcRoutes = serve(AppRpcs, "/louver/rpc").pipe(
  Layer.provide([
    AuthenticatedLayer,
    ManagementHandlers,
    RequireAppOrigin,
    UserHandlers,
  ])
);
