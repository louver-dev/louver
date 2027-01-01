import * as Arr from "effect/Array";
import type * as Cause from "effect/Cause";
import * as Effect from "effect/Effect";
import * as HttpApiError from "effect/http-api/HttpApiError";
import * as Headers from "effect/http/Headers";
import * as HttpEffect from "effect/http/HttpEffect";
import * as HttpRouter from "effect/http/HttpRouter";
import * as HttpServerError from "effect/http/HttpServerError";
import * as HttpServerRequest from "effect/http/HttpServerRequest";
import * as HttpServerResponse from "effect/http/HttpServerResponse";
import * as HttpStatus from "effect/http/HttpStatus";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Str from "effect/String";
import { routerLayer, set } from "evlog/effect";

import { thrownIn } from "#worker/log/thrown-in.ts";

const badRequest = HttpStatus.fromLiteral("BadRequest");

/** The header with the id of a request. The Worker sets it, so it never comes from outside. */
export const requestIdHeader = "x-request-id";

const TellRequestId = HttpRouter.middleware(
  (handler) =>
    Effect.gen(function* () {
      const { headers } = yield* HttpServerRequest.HttpServerRequest;

      const requestId = Option.getOrThrow(
        Headers.get(headers, requestIdHeader)
      );

      yield* HttpEffect.appendPreResponseHandler((_request, response) =>
        response.pipe(
          HttpServerResponse.setHeader(requestIdHeader, requestId),
          Effect.succeed
        )
      );

      return yield* handler;
    }),
  { global: true }
);

const failureOf = (
  thrown: ReturnType<typeof thrownIn>[number],
  status: number
) => {
  if (HttpServerError.isHttpServerError(thrown)) {
    return [thrown.reason._tag];
  }

  return HttpApiError.HttpApiSchemaError.is(thrown) && status === badRequest
    ? [`The ${Str.toLowerCase(thrown.kind)} is not valid`]
    : [];
};

const answerWithoutAddress = Effect.fnUntraced(function* <E>(
  cause: Cause.Cause<E>
) {
  const [response] = yield* HttpServerError.causeResponse(cause);

  const failures = cause.pipe(
    thrownIn,
    Arr.flatMap((thrown) => failureOf(thrown, response.status))
  );

  if (Arr.isReadonlyArrayEmpty(failures)) {
    return yield* Effect.failCause(cause);
  }

  yield* set({ failure: failures[0] });

  return response;
});

const HideAddress = HttpRouter.middleware(
  (handler) =>
    set({ path: "unknown" }).pipe(
      Effect.andThen(handler),
      Effect.catchCause(answerWithoutAddress)
    ),
  { global: true }
);

const LogRoute = HttpRouter.middleware((handler) =>
  Effect.flatMap(HttpRouter.RouteContext, ({ route }) =>
    Effect.andThen(set({ path: route.path }), handler)
  )
).layer;

/** Writes one log entry for each request to the routes, and answers with the id of the request in the header `x-request-id`. `path` is the one of the route, such as `/assets/:name`, because an address can contain anything that somebody typed. */
export const RequestLog = LogRoute.pipe(
  Layer.provideMerge(HideAddress),
  Layer.provideMerge(routerLayer()),
  Layer.provideMerge(TellRequestId)
);
