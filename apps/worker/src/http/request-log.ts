import * as Arr from "effect/Array";
import * as Cause from "effect/Cause";
import * as Effect from "effect/Effect";
import * as Headers from "effect/http/Headers";
import * as HttpRouter from "effect/http/HttpRouter";
import * as HttpServerError from "effect/http/HttpServerError";
import * as HttpServerRequest from "effect/http/HttpServerRequest";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import { routerLayer, set } from "evlog/effect";

const OwnRequestId = HttpRouter.middleware(
  (handler) =>
    Effect.updateService(
      handler,
      HttpServerRequest.HttpServerRequest,
      (request) =>
        request.modify({
          headers: Headers.remove(request.headers, "x-request-id"),
        })
    ),
  { global: true }
);

const answerWithoutAddress = Effect.fnUntraced(function* <E>(
  cause: Cause.Cause<E>
) {
  const problem = Arr.findFirst(
    Arr.flatMap(cause.reasons, (reason) => {
      if (Cause.isInterruptReason(reason)) {
        return [];
      }

      return [Cause.isDieReason(reason) ? reason.defect : reason.error];
    }),
    (thrown) => HttpServerError.isHttpServerError(thrown)
  );

  if (Option.isNone(problem)) {
    return yield* Effect.failCause(cause);
  }

  yield* Effect.logWarning(problem.value.reason._tag);

  const [response] = yield* HttpServerError.causeResponse(cause);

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

/** Writes one log entry for each request to the routes. `path` is the one of the route, such as `/assets/:name`, and the id of the request is always new, because an address and a header can contain anything that somebody typed. */
export const RequestLog = LogRoute.pipe(
  Layer.provideMerge(HideAddress),
  Layer.provideMerge(routerLayer()),
  Layer.provideMerge(OwnRequestId)
);
