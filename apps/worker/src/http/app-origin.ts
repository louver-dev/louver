import * as Effect from "effect/Effect";
import * as HttpMethod from "effect/http/HttpMethod";
import * as HttpRouter from "effect/http/HttpRouter";
import * as HttpServerRequest from "effect/http/HttpServerRequest";
import * as HttpServerResponse from "effect/http/HttpServerResponse";
import * as HttpStatus from "effect/http/HttpStatus";

import { Env } from "#worker/env.ts";

/**
 * Refuses requests that a page of another website sends, if they can change something. A browser also
 * names the origin when it loads the scripts and the fonts of a page, so a `GET` is always fine.
 */
export const RequireAppOrigin = HttpRouter.middleware(
  Effect.map(Env, ({ APP_URL }) => {
    const { origin: appOrigin } = new URL(APP_URL);

    return (handler) =>
      Effect.flatMap(
        HttpServerRequest.HttpServerRequest,
        ({ headers, method }) =>
          !HttpMethod.hasBody(method) ||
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
