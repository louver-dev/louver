import * as Effect from "effect/Effect";
import * as Fn from "effect/Function";
import * as Headers from "effect/http/Headers";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientError from "effect/http/HttpClientError";
import * as HttpClientRequest from "effect/http/HttpClientRequest";
import type * as HttpRouter from "effect/http/HttpRouter";
import * as HttpServerRequest from "effect/http/HttpServerRequest";
import * as HttpServerResponse from "effect/http/HttpServerResponse";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Scope from "effect/Scope";

/**
 * Calls the other routes of the router without a connection, as the visitor who sent the request.
 * An answer that is a stream stays open as long as the layer.
 */
export const ownClient = (
  router: HttpRouter.HttpRouter,
  visitor: HttpServerRequest.HttpServerRequest
) => {
  const cookie = Headers.get(visitor.headers, "cookie").pipe(
    Option.getOrElse(() => "")
  );

  const answer = (request: HttpClientRequest.HttpClientRequest) =>
    Fn.flow(
      router.asHttpEffect,
      Effect.mapBoth({
        onFailure: (cause) =>
          new HttpClientError.HttpClientError({
            reason: new HttpClientError.TransportError({ cause, request }),
          }),
        onSuccess: (response) =>
          HttpServerResponse.toClientResponse(response, { request }),
      })
    )();

  return Layer.effect(
    HttpClient.HttpClient,
    Effect.scope.pipe(
      Effect.map((scope) =>
        HttpClient.makeWith<
          HttpClientError.HttpClientError,
          never,
          HttpClientError.HttpClientError,
          never
        >(
          Effect.flatMap((request) =>
            answer(request).pipe(
              Effect.provideService(
                HttpServerRequest.HttpServerRequest,
                request.pipe(
                  HttpClientRequest.setHeader("cookie", cookie),
                  HttpServerRequest.fromClientRequest
                )
              ),
              Scope.provide(scope)
            )
          ),
          Effect.succeed
        )
      )
    )
  );
};
