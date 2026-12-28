import * as Effect from "effect/Effect";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientError from "effect/http/HttpClientError";
import type * as HttpClientRequest from "effect/http/HttpClientRequest";
import type * as HttpClientResponse from "effect/http/HttpClientResponse";
import * as Layer from "effect/Layer";
import * as RpcClient from "effect/rpc/RpcClient";
import * as RpcClientError from "effect/rpc/RpcClientError";
import * as Stream from "effect/Stream";

/**
 * How long a client waits for the whole answer to a call, so that nothing waits for ever. A server
 * that needs longer counts as one that does not answer. `LimitSilence` is for the live connection,
 * because it stays open.
 */
export const answerLimit = "30 seconds";

/** Fails each call that is not done after `answerLimit`, like a call without a connection. */
export const LimitCalls = RpcClient.Protocol.pipe(
  Effect.map((protocol) =>
    RpcClient.Protocol.of({
      ...protocol,
      send: (clientId, request, transferables) =>
        protocol.send(clientId, request, transferables).pipe(
          Effect.timeoutOrElse({
            duration: answerLimit,
            orElse: () =>
              Effect.fail(
                new RpcClientError.RpcClientError({
                  reason: new HttpClientError.HttpClientErrorSchema({
                    kind: "TransportError",
                  }),
                })
              ),
          })
        ),
    })
  ),
  Layer.effect(RpcClient.Protocol),
  Layer.fresh
);

const silenceLimit = "35 seconds";

const failWhenSilent = <E, R>(
  answer: Effect.Effect<HttpClientResponse.HttpClientResponse, E, R>,
  request: HttpClientRequest.HttpClientRequest
) => {
  const lost = new HttpClientError.HttpClientError({
    reason: new HttpClientError.TransportError({ request }),
  });

  return answer.pipe(
    Effect.timeoutOrElse({
      duration: silenceLimit,
      orElse: () => Effect.fail(lost),
    }),
    Effect.map((response) => {
      const stream = Stream.timeoutOrElse(response.stream, {
        duration: silenceLimit,
        orElse: () => Stream.fail(lost),
      });

      return Object.defineProperty(response, "stream", { value: stream });
    })
  );
};

/**
 * Fails a request like one without a connection when the server sends nothing for 35 seconds. Each
 * piece of the answer starts the time again, so a long answer can take as long as it needs on a slow
 * connection.
 */
export const LimitSilence = HttpClient.HttpClient.pipe(
  Effect.map(HttpClient.transform(failWhenSilent)),
  Layer.effect(HttpClient.HttpClient)
);
