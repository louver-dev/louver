import { SdkApi, SdkKeyAuth } from "@louver/api/sdk";
import { SdkKeyRejected, SdkSecretSchema } from "@louver/contracts/sdk/secret";
import type { Ruleset } from "@louver/core/ruleset/ruleset";
import { applyUpdate } from "@louver/core/ruleset/update";
import * as ByteSize from "effect/ByteSize";
import * as Cause from "effect/Cause";
import * as Effect from "effect/Effect";
import * as HttpApiClient from "effect/http-api/HttpApiClient";
import * as HttpApiMiddleware from "effect/http-api/HttpApiMiddleware";
import * as FetchHttpClient from "effect/http/FetchHttpClient";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientRequest from "effect/http/HttpClientRequest";
import * as HttpClientResponse from "effect/http/HttpClientResponse";
import * as Layer from "effect/Layer";
import * as Predicate from "effect/Predicate";
import * as Redacted from "effect/Redacted";
import * as Schedule from "effect/Schedule";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import * as Str from "effect/String";

class ConnectionClosed extends Schema.TaggedError<
  ConnectionClosed,
  { readonly brand: unique symbol }
>()("ConnectionClosed", {}) {}

const longestSilence = "45 seconds";
const longestPauseBeforeJitter = "25 seconds";

const largestEvent = "32 MiB";
const pauseWhenTooLarge = "15 minutes";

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

const nothing = { flags: {}, segments: {}, version: 0 } satisfies Ruleset;

const isSdkSecret = Schema.is(SdkSecretSchema);

const refusals = new Map([
  [
    "SdkKeyRejected",
    "Louver rejected this SDK key. The flags keep their values. Create a new key and restart the app",
  ],
  [
    "ServerKeyRequired",
    "This SDK key is for browsers. The flags keep their values. Create a key of the kind `server` and restart the app",
  ],
]);

const isTooLarge = Predicate.isTagged("SseError");

const tooLarge = `The rules of this environment are larger than ${largestEvent}. The flags keep their last values, or their defaults if the app has not loaded any rules yet. Delete flags or segments, or remove users from large segments. The app tries again about every ${pauseWhenTooLarge}. To load the rules sooner, restart the app`;

const reconnects = Schedule.min([
  Schedule.exponential("500 millis"),
  Schedule.spaced(longestPauseBeforeJitter),
]).pipe(
  Schedule.setInputType<{ readonly _tag: string }>(),
  Schedule.modifyDelay(({ duration, input }) =>
    Effect.succeed(isTooLarge(input) ? pauseWhenTooLarge : duration)
  ),
  Schedule.jittered,
  Schedule.while(({ input }) => !refusals.has(input._tag))
);

/**
 * Loads the rules of one environment and gets changes. It reconnects until Louver rejects the SDK key.
 *
 * @returns The current rules, and then the new rules after each change.
 */
export const followRulesets = ({
  sdkKey,
  url,
}: {
  readonly sdkKey: Redacted.Redacted;
  readonly url: string;
}) => {
  const secret = sdkKey.pipe(Redacted.value, Str.trim, Redacted.make);

  return Stream.unwrap(
    HttpApiClient.make(SdkApi, {
      transformClient: (client) =>
        client.pipe(
          HttpClient.mapRequest(HttpClientRequest.prependUrl(url)),
          endWhenSilent
        ),
    }).pipe(
      Effect.flatMap((client) =>
        isSdkSecret(secret)
          ? client.rulesets({
              sseOptions: {
                maxEventSize: ByteSize.toNumberUnsafe(
                  ByteSize.fromInputUnsafe(largestEvent)
                ),
              },
            })
          : new SdkKeyRejected()
      ),
      Effect.timeout(longestSilence)
    )
  ).pipe(
    Stream.mapAccum(
      () => nothing,
      (before: Ruleset, update) => {
        const ruleset = applyUpdate(before, update);

        return [ruleset, [ruleset]];
      }
    ),
    Stream.concat(Stream.fail(new ConnectionClosed())),
    Stream.tapCause((cause) =>
      Cause.hasDies(cause)
        ? Effect.logError(
            "The connection to Louver failed with an unexpected error",
            cause
          )
        : Effect.void
    ),
    Stream.catchCauseIf(Predicate.not(Cause.hasFails), () =>
      Stream.fail(new ConnectionClosed())
    ),
    Stream.tapError((failure) => {
      const advice = isTooLarge(failure)
        ? tooLarge
        : refusals.get(failure._tag);

      const log =
        advice === undefined
          ? Effect.logWarning("No connection to Louver. Trying again")
          : Effect.logError(advice);

      return log.pipe(
        Effect.annotateLogs({
          reason:
            "message" in failure
              ? `${failure._tag} ${failure.message}`
              : failure._tag,
        }),
        Effect.andThen(Effect.logDebug(failure))
      );
    }),
    Stream.retry(reconnects),
    Stream.catch(() => Stream.empty),
    Stream.provide(
      Layer.merge(
        HttpApiMiddleware.layerClientSecurity(
          SdkKeyAuth,
          "bearer",
          Effect.succeed(secret)
        ),
        FetchHttpClient.layer
      )
    )
  );
};
