import * as Effect from "effect/Effect";
import * as HttpClientError from "effect/http/HttpClientError";
import * as Layer from "effect/Layer";
import * as RpcClient from "effect/rpc/RpcClient";
import * as RpcClientError from "effect/rpc/RpcClientError";

/**
 * How long a client waits for the whole answer to a call, so that nothing waits for ever. A server
 * that needs longer counts as one that does not answer. `keepConnected` has its own limit, because
 * the live connection stays open.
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
