import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as HttpClientError from "effect/http/HttpClientError";
import * as Layer from "effect/Layer";
import * as Predicate from "effect/Predicate";
import * as RpcClient from "effect/rpc/RpcClient";
import * as RpcClientError from "effect/rpc/RpcClientError";
import type * as RpcMessage from "effect/rpc/RpcMessage";
import * as Schema from "effect/Schema";

import { SessionNews } from "./session-news.ts";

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

const isUnauthorized = Schema.is(Schema.TaggedStruct("Unauthorized", {}));

const isQuestion = (
  request: RpcMessage.FromClientEncoded
): request is RpcMessage.RequestEncoded =>
  Predicate.isTagged(request, "Request") && request.tag === "users.current";

const isRefused = (response: RpcMessage.FromServerEncoded) =>
  Predicate.isTagged(response, "Exit") &&
  Predicate.isTagged(response.exit, "Failure") &&
  Arr.some(
    response.exit.cause,
    (reason) =>
      Predicate.isTagged(reason, "Fail") && isUnauthorized(reason.error)
  );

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
 * It also reports to `SessionNews` when the session is over. Who asks for the signed-in user hears
 * that from the answer, so `users.current` reports nothing.
 * Every client that uses it keeps its own connection.
 */
export const ReadServerErrors = Effect.gen(function* () {
  const protocol = yield* RpcClient.Protocol;
  const { report } = yield* SessionNews;
  const questions = new Set<string>();

  return RpcClient.Protocol.of({
    ...protocol,
    run: (clientId, receive) =>
      protocol.run(clientId, (response) => {
        const isAnswer =
          Predicate.isTagged(response, "Exit") &&
          questions.delete(`${response.requestId}`);

        return receive(readable(response)).pipe(
          Effect.andThen(
            isRefused(response) && !isAnswer ? report : Effect.void
          )
        );
      }),
    send: (clientId, request, transferables) => {
      if (isQuestion(request)) {
        questions.add(`${request.id}`);
      }

      return protocol.send(clientId, request, transferables);
    },
  });
}).pipe(Layer.effect(RpcClient.Protocol), Layer.fresh);
