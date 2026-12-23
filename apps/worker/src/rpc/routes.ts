import { AuthenticatedLayer, UserHandlers } from "@louver/auth/rpc";
import { AppRpcs } from "@louver/rpc/app";
import { ManagementHandlers } from "@louver/server/rpc";
import { Effect, Layer } from "effect";
import {
  HttpRouter,
  HttpServerRequest,
  HttpServerResponse,
  HttpStatus,
} from "effect/http";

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
