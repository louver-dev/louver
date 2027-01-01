import * as Arr from "effect/Array";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Headers from "effect/http/Headers";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientError from "effect/http/HttpClientError";
import type * as HttpClientResponse from "effect/http/HttpClientResponse";
import * as HttpStatus from "effect/http/HttpStatus";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Predicate from "effect/Predicate";
import * as Ref from "effect/Ref";
import * as RpcClient from "effect/rpc/RpcClient";
import * as RpcClientError from "effect/rpc/RpcClientError";
import type * as RpcMessage from "effect/rpc/RpcMessage";
import * as Schema from "effect/Schema";

import { ServerErrorNews } from "./server-error-news.ts";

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

const reportId = (
  report: (requestId: string) => Effect.Effect<void>,
  requestId: Option.Option<string>
) => Option.match(requestId, { onNone: () => Effect.void, onSome: report });

const versionOfOwnIds = 7;

const isOwnId = Schema.is(Schema.String.check(Schema.isUUID(versionOfOwnIds)));

const requestIdOf = ({ headers }: HttpClientResponse.HttpClientResponse) =>
  Headers.get(headers, "x-request-id").pipe(Option.filter(isOwnId));

const AnswerId = Context.Reference<Ref.Ref<Option.Option<string>>>(
  "@louver/dashboard/api/server-errors/AnswerId",
  { defaultValue: () => Ref.makeUnsafe(Option.none<string>()) }
);

/**
 * Makes a call fail with the kind `StatusCodeError` when the server has an unexpected error, so that
 * a page can say it, and reports the request to `ServerErrorNews`. Without this layer, the component
 * that called stops and leaves an empty place. Every client that uses it keeps its own connection.
 */
export const ReadServerErrors = Effect.gen(function* () {
  const protocol = yield* RpcClient.Protocol;
  const { report } = yield* ServerErrorNews;

  const reportAnswer = AnswerId.pipe(
    Effect.flatMap(Ref.get),
    Effect.flatMap((requestId) => reportId(report, requestId))
  );

  return RpcClient.Protocol.of({
    ...protocol,
    run: (clientId, receive) =>
      protocol.run(clientId, (response) => {
        const read = readable(response);

        return read === response
          ? receive(response)
          : Effect.andThen(reportAnswer, receive(read));
      }),
    send: (clientId, request, transferables) =>
      protocol
        .send(clientId, request, transferables)
        .pipe(
          Effect.provideServiceEffect(AnswerId, Ref.make(Option.none<string>()))
        ),
  });
}).pipe(Layer.effect(RpcClient.Protocol), Layer.fresh);

const serverError = HttpStatus.fromLiteral("InternalServerError");

/** The status of the answer when a request is larger than the server takes. */
export const tooLarge = HttpStatus.fromLiteral("PayloadTooLarge");

/** The HTTP client, which reports a request to `ServerErrorNews` when its answer has a status of 500 or higher. */
export const reportingClient = Effect.gen(function* () {
  const client = yield* HttpClient.HttpClient;
  const { report } = yield* ServerErrorNews;

  return HttpClient.tap(client, (response) =>
    response.status < serverError
      ? Effect.void
      : reportId(report, requestIdOf(response))
  );
});

const RefuseErrorPages = reportingClient.pipe(
  Effect.map((client) =>
    client.pipe(
      HttpClient.tap((response) =>
        Effect.flatMap(AnswerId, Ref.set(requestIdOf(response)))
      ),
      HttpClient.filterStatus(
        (status) => status < serverError && status !== tooLarge
      )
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
