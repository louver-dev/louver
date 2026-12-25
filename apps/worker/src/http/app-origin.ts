import * as Effect from "effect/Effect";
import * as HttpRouter from "effect/http/HttpRouter";
import * as HttpServerRequest from "effect/http/HttpServerRequest";
import * as HttpServerResponse from "effect/http/HttpServerResponse";
import * as HttpStatus from "effect/http/HttpStatus";

import { Env } from "../env.ts";

/** Refuses requests that a page of another website sends. */
export const RequireAppOrigin = HttpRouter.middleware(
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
