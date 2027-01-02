import { readUpdate } from "@louver/core/ruleset/read-update";
import { applyUpdate } from "@louver/core/ruleset/update";
import { nothingSaved, rulesetOf } from "@louver/core/saved";
import { missingServer } from "@louver/core/sdk/address";
import { rulesRequest } from "@louver/core/sdk/rules-request";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Fn from "effect/Function";
import * as HashSet from "effect/HashSet";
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

type RulesRequest = ReturnType<typeof rulesRequest>["request"];

const requestOf = ({ body, headers }: RulesRequest["init"], url: string) =>
  body === undefined
    ? HttpClientRequest.get(url, { headers })
    : HttpClientRequest.post(url, { headers }).pipe(
        HttpClientRequest.bodyText(body, headers["content-type"])
      );

const receive = ({ init, refusals }: RulesRequest, url: string) =>
  HttpClient.HttpClient.pipe(
    Effect.map(HttpClient.withScope),
    Effect.flatMap(({ execute }) => execute(requestOf(init, url))),
    Effect.map(HttpClientResponse.toWeb),
    Effect.flatMap(Effect.fromOption),
    Effect.mapError(({ cause }) => lost("Louver does not answer", cause)),
    Effect.provideService(HttpClient.TracerDisabledWhen, Fn.constTrue),
    (answer) =>
      openAnswer(answer, (cause) => lost("The connection broke", cause)),
    Effect.flatMap(({ bytes, status }) => {
      const refusal = refusals[status];

      if (refusal !== undefined) {
        return Effect.fail(
          new ConnectionLost({ isFinal: true, message: refusal })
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

const updatesFrom = (request: RulesRequest, url: string) =>
  Stream.mapEffect(receive(request, url), (data) =>
    Effect.try({
      catch: (cause) =>
        lost("Louver cannot use an answer of the server", cause),
      try: () => readUpdate(data),
    })
  );

const makeReports = Effect.gen(function* () {
  const last = yield* Ref.make(Option.none<string>());
  const told = yield* Ref.make(HashSet.empty<string>());

  return {
    forget: Ref.set(last, Option.none()),
    report: Effect.fnUntraced(function* (problem: ConnectionLost) {
      const text = withCauses(problem);
      const before = yield* Ref.getAndSet(last, Option.some(text));

      if (!Option.contains(before, text)) {
        yield* Effect.logWarning(
          "Louver has a problem with its server. The flags keep their last values",
          problem
        );
      }
    }),
    tellOnce: Effect.fnUntraced(function* (problem: string) {
      const before = yield* Ref.getAndUpdate(told, HashSet.add(problem));

      if (!HashSet.has(before, problem)) {
        yield* Effect.logWarning(problem);
      }
    }),
  };
});

/**
 * Keeps the newest rules from a server over one connection, as long as the scope is open. It connects again until the server rejects the SDK key.
 *
 * @param options - Where the server is.
 * @param described - What the app says about its users. The server gets it with each new connection.
 * @returns `ready` waits for the first rules, for at most 5 seconds after the first call. `rulesets` emits the rules after `ready`, and then each new version. A reader that is slow gets only the last one.
 */
export const followServer = Effect.fnUntraced(function* (
  { sdkKey, url }: ServerOptions,
  described: Pick<Parameters<typeof rulesRequest>[0], "contexts" | "user">
) {
  const secret = yield* sdkKey;

  const {
    fallback,
    request,
    url: address,
    warnings,
  } = yield* Effect.sync(() =>
    rulesRequest({ ...described, sdkKey: Redacted.value(secret), url })
  );

  const newest = yield* SubscriptionRef.make(rulesetOf(nothingSaved));
  const first = yield* Deferred.make();

  const { forget, report, tellOnce } = yield* makeReports;

  const finish = Deferred.succeed(first, undefined);

  const scope = yield* Effect.scope;

  const limitWait = yield* Effect.sleep(firstWait).pipe(
    Effect.andThen(finish),
    Effect.forkIn(scope),
    Effect.uninterruptible,
    Effect.cached
  );

  const ready = Effect.andThen(limitWait, Deferred.await(first));

  yield* Effect.forEach(warnings, (warning) => tellOnce(warning), {
    concurrency: 1,
    discard: true,
  });

  const rules =
    fallback === undefined
      ? updatesFrom(request, address)
      : updatesFrom(request, address).pipe(
          Stream.catchIf(
            ({ isFinal }) => isFinal,
            ({ message }) =>
              updatesFrom(fallback, address).pipe(
                Stream.tap(() => tellOnce(message))
              )
          )
        );

  yield* rules.pipe(
    Stream.tap(() => forget),
    Stream.tap((update) =>
      update.problem === undefined
        ? SubscriptionRef.update(newest, (before) =>
            applyUpdate(before, update)
          ).pipe(Effect.andThen(finish))
        : tellOnce(update.problem)
    ),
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
