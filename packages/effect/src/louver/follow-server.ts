import { readUpdate } from "@louver/core/ruleset/read-update";
import { applyUpdate } from "@louver/core/ruleset/update";
import { nothingSaved, rulesetOf } from "@louver/core/saved";
import { missingServer } from "@louver/core/sdk/address";
import { contextsRequest } from "@louver/core/sdk/contexts-request";
import { refusals, rulesRequest } from "@louver/core/sdk/rules-request";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Fn from "effect/Function";
import * as FetchHttpClient from "effect/http/FetchHttpClient";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientRequest from "effect/http/HttpClientRequest";
import * as HttpClientResponse from "effect/http/HttpClientResponse";
import * as HttpStatus from "effect/http/HttpStatus";
import * as Option from "effect/Option";
import * as Redacted from "effect/Redacted";
import * as Ref from "effect/Ref";
import * as Schedule from "effect/Schedule";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import * as SubscriptionRef from "effect/SubscriptionRef";

import type { ServerOptions } from "#effect/server/server-options.ts";

import { describeUsers } from "./describe-users.ts";
import { openAnswer } from "./open-answer.ts";
import { dataOf } from "./server-sent-events.ts";

const firstWait = "5 seconds";
const longestSilence = "45 seconds";

class ConnectionLost extends Schema.TaggedError<
  ConnectionLost,
  { readonly brand: unique symbol }
>()("ConnectionLost", {
  cause: Schema.optional(Schema.Defect()),
  isFinal: Schema.Boolean,
  message: Schema.String,
}) {}

const lost = (message: string, cause?: unknown) =>
  new ConnectionLost({ cause, message, isFinal: false });

const isRefusal = (status: number): status is keyof typeof refusals =>
  status in refusals;

const messageFor = (status: number) =>
  status === HttpStatus.fromLiteral("NotFound")
    ? missingServer
    : `Louver answered with status ${status}`;

const withCauses = ({ cause, message }: Error): string =>
  cause instanceof Error ? `${message}: ${withCauses(cause)}` : message;

const reconnects = Schedule.min([
  Schedule.exponential("500 millis"),
  Schedule.spaced("25 seconds"),
]).pipe(
  Schedule.jittered,
  Schedule.setInputType<ConnectionLost>(),
  Schedule.while(({ input }) => !input.isFinal)
);

const receive = ({
  key,
  url,
}: Pick<ReturnType<typeof rulesRequest>, "key" | "url">) =>
  HttpClient.HttpClient.pipe(
    Effect.map(HttpClient.withScope),
    Effect.flatMap(({ execute }) =>
      HttpClientRequest.get(url).pipe(
        HttpClientRequest.bearerToken(key),
        execute
      )
    ),
    Effect.map(HttpClientResponse.toWeb),
    Effect.flatMap(Effect.fromOption),
    Effect.mapError(({ cause }) => lost("Louver does not answer", cause)),
    Effect.provideService(HttpClient.TracerDisabledWhen, Fn.constTrue),
    (request) =>
      openAnswer(request, (cause) => lost("The connection broke", cause)),
    Effect.flatMap(({ bytes, status }) => {
      if (isRefusal(status)) {
        return Effect.fail(
          new ConnectionLost({ isFinal: true, message: refusals[status] })
        );
      }

      return status === HttpStatus.fromLiteral("Ok")
        ? Effect.succeed(bytes)
        : Effect.fail(lost(messageFor(status)));
    }),
    Stream.unwrap,
    Stream.timeoutOrElse({
      duration: longestSilence,
      orElse: () => Stream.fail(lost("Louver sent nothing for 45 seconds")),
    }),
    Stream.decodeText(),
    dataOf,
    Stream.concat(Stream.fail(lost("Louver closed the connection")))
  );

/**
 * Keeps the newest rules from a server over one connection, as long as the scope is open. It connects again until the server rejects the SDK key.
 *
 * @param options - Where the server is.
 * @param described - What the app says about its users. The server gets it with each new connection, and then each day.
 * @returns `ready` waits for the first rules, for at most 5 seconds after the first call. `rulesets` emits the rules after `ready`, and then each new version. A reader that is slow gets only the last one.
 */
export const followServer = Effect.fnUntraced(function* (
  { sdkKey, url }: ServerOptions,
  described: Parameters<typeof contextsRequest>[1]
) {
  const secret = yield* sdkKey;

  const request = yield* Effect.sync(() =>
    rulesRequest({ sdkKey: Redacted.value(secret), url })
  );

  const users = yield* describeUsers({
    description: contextsRequest(url, described),
    key: request.key,
  });

  const newest = yield* SubscriptionRef.make(rulesetOf(nothingSaved));
  const first = yield* Deferred.make();

  const reported = yield* Ref.make(Option.none<string>());

  const report = Effect.fnUntraced(function* (problem: ConnectionLost) {
    const text = withCauses(problem);
    const last = yield* Ref.getAndSet(reported, Option.some(text));

    if (!Option.contains(last, text)) {
      yield* Effect.logWarning(
        "Louver has a problem with its server. The flags keep their last values",
        problem
      );
    }
  });

  const finish = Deferred.succeed(first, undefined);

  const scope = yield* Effect.scope;

  const limitWait = yield* Effect.sleep(firstWait).pipe(
    Effect.andThen(finish),
    Effect.forkIn(scope),
    Effect.uninterruptible,
    Effect.cached
  );

  const ready = Effect.andThen(limitWait, Deferred.await(first));

  if (request.warning !== undefined) {
    yield* Effect.logWarning(request.warning);
  }

  yield* receive(request).pipe(
    Stream.mapEffect((data) =>
      SubscriptionRef.updateEffect(newest, (before) =>
        Effect.try({
          catch: (cause) =>
            lost("Louver cannot use an answer of the server", cause),
          try: () => applyUpdate(before, readUpdate(data)),
        })
      )
    ),
    Stream.tap(() => Ref.set(reported, Option.none())),
    Stream.tap(() => finish),
    Stream.tap(() => users.start),
    Stream.tapError(() => users.stop),
    Stream.tapError(report),
    Stream.retry(reconnects),
    Stream.provide(FetchHttpClient.layer),
    Stream.runDrain,
    Effect.ignore,
    Effect.ensuring(finish),
    Effect.forkScoped
  );

  return {
    ready,
    rulesets: Stream.concat(
      Stream.fromEffectDrain(ready),
      SubscriptionRef.changes(newest)
    ).pipe(Stream.buffer({ capacity: 1, strategy: "sliding" })),
    ruleset: () => SubscriptionRef.getUnsafe(newest),
  };
});
