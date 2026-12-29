import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientError from "effect/http/HttpClientError";
import * as HttpStatus from "effect/http/HttpStatus";
import * as Layer from "effect/Layer";
import * as Predicate from "effect/Predicate";
import * as RpcClient from "effect/rpc/RpcClient";
import * as RpcClientError from "effect/rpc/RpcClientError";
import type * as RpcMessage from "effect/rpc/RpcMessage";
import * as Schema from "effect/Schema";

const FailedCallSchema = Schema.TaggedStruct("ClientProtocolError", {
  error: RpcClientError.RpcClientError,
  requestIds: Schema.Union([Schema.String, Schema.Finite]).pipe(
    Schema.Array,
    Schema.optionalKey
  ),
});

const failedCall = (
  calls: Pick<typeof FailedCallSchema.Type, "requestIds"> = {}
) =>
  FailedCallSchema.make({
    ...calls,
    error: new RpcClientError.RpcClientError({
      reason: new HttpClientError.HttpClientErrorSchema({
        kind: "StatusCodeError",
      }),
    }),
  });

const readable = (response: RpcMessage.FromServerEncoded) => {
  if (Predicate.isTagged(response, "Defect")) {
    return failedCall();
  }

  return Predicate.isTagged(response, "Exit") &&
    Predicate.isTagged(response.exit, "Failure") &&
    Arr.some(response.exit.cause, Predicate.isTagged("Die"))
    ? failedCall({ requestIds: [response.requestId] })
    : response;
};

/**
 * Makes a call fail with the kind `StatusCodeError` when the server has an unexpected error, so that
 * a page can say it. Without this layer, the component that called stops and leaves an empty place.
 * Every client that uses it keeps its own connection.
 */
export const ReadServerErrors = Effect.gen(function* () {
  const protocol = yield* RpcClient.Protocol;

  return RpcClient.Protocol.of({
    ...protocol,
    run: (clientId, receive) =>
      protocol.run(clientId, (response) => receive(readable(response))),
  });
}).pipe(Layer.effect(RpcClient.Protocol), Layer.fresh);

const serverError = HttpStatus.fromLiteral("InternalServerError");

/** The status of the answer when a request is larger than the server takes. */
export const tooLarge = HttpStatus.fromLiteral("PayloadTooLarge");

const RefuseErrorPages = HttpClient.HttpClient.pipe(
  Effect.map(
    HttpClient.filterStatus(
      (status) => status < serverError && status !== tooLarge
    )
  ),
  Layer.effect(HttpClient.HttpClient),
  Layer.fresh
);

/**
 * Sends calls to the server at `url`. A call fails with the kind `StatusCodeError` when the
 * answer has a status of 500 or higher, for example from a proxy while the server restarts, or when
 * the call is `tooLarge`.
 */
export const serverAt = (url: string) =>
  RpcClient.layerProtocolHttp({ url }).pipe(Layer.provide(RefuseErrorPages));
