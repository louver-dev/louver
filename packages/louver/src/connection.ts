import { SdkApi, SdkKeyAuth } from "@louver/contracts/sdk-api";
import type { Redacted } from "effect";
import { Cause, Effect, Layer, Schedule, Schema, Stream } from "effect";
import {
  FetchHttpClient,
  HttpClient,
  HttpClientRequest,
  HttpClientResponse,
} from "effect/http";
import { HttpApiClient, HttpApiMiddleware } from "effect/http-api";

class ConnectionClosed extends Schema.TaggedError<
  ConnectionClosed,
  { readonly brand: unique symbol }
>()("ConnectionClosed", {}) {}

const longestSilence = "45 seconds";

const endWhenSilent = HttpClient.transformResponse(
  Effect.flatMap(({ headers, request, status, stream }) =>
    Stream.timeout(stream, longestSilence).pipe(
      Stream.toReadableStreamEffect(),
      Effect.map((body) =>
        HttpClientResponse.fromWeb(
          request,
          new Response(body, { headers, status })
        )
      )
    )
  )
);

const isRefused = ({ _tag }: { readonly _tag: string }) =>
  _tag === "SdkKeyRejected" || _tag === "ServerKeyRequired";

const reconnects = Schedule.min([
  Schedule.exponential("500 millis"),
  Schedule.spaced("30 seconds"),
]).pipe(
  Schedule.jittered,
  Schedule.setInputType<{ readonly _tag: string }>(),
  Schedule.while(({ input }) => !isRefused(input))
);

/** Follows the rulesets of one environment. It reconnects until the key is refused, which only a new key can fix. */
export const followRulesets = ({
  sdkKey,
  url,
}: {
  readonly sdkKey: Redacted.Redacted;
  readonly url: string;
}) =>
  Stream.unwrap(
    HttpApiClient.make(SdkApi, {
      transformClient: (client) =>
        client.pipe(
          HttpClient.mapRequest(HttpClientRequest.prependUrl(url)),
          endWhenSilent
        ),
    }).pipe(
      Effect.flatMap((client) => client.rulesets()),
      Effect.timeout(longestSilence)
    )
  ).pipe(
    Stream.concat(Stream.fail(new ConnectionClosed())),
    Stream.catchCause((cause) =>
      Cause.hasFails(cause)
        ? Stream.failCause(cause)
        : Stream.unwrap(
            Effect.as(
              Effect.logError("Louver broke off with a defect", cause),
              Stream.fail(new ConnectionClosed())
            )
          )
    ),
    Stream.tapError((error) =>
      (isRefused(error)
        ? Effect.logError(
            "Louver refuses this SDK key. Flags keep the values they have"
          )
        : Effect.logWarning("No connection to Louver, trying again")
      ).pipe(
        Effect.annotateLogs({
          reason:
            "message" in error ? `${error._tag} ${error.message}` : error._tag,
        }),
        Effect.andThen(Effect.logDebug(error))
      )
    ),
    Stream.retry(reconnects),
    Stream.catch(() => Stream.empty),
    Stream.provide(
      Layer.merge(
        HttpApiMiddleware.layerClientSecurity(
          SdkKeyAuth,
          "bearer",
          Effect.succeed(sdkKey)
        ),
        FetchHttpClient.layer
      )
    )
  );
