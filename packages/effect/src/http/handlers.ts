import { readFlagsRequest } from "@louver/core/ruleset/flags-request";
import type { Ruleset } from "@louver/core/ruleset/ruleset";
import type { SavedFlags } from "@louver/core/saved";
import { hashOf, isSecret } from "@louver/core/saved/sdk-key";
import { eventsOfFlags, eventsOfRules } from "@louver/core/sdk/events";
import type { Refusal } from "@louver/core/sdk/requests";
import { answers, refusalFor, subjectOf } from "@louver/core/sdk/requests";
import * as Arr from "effect/Array";
import * as ByteSize from "effect/ByteSize";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as HttpServerRequest from "effect/http/HttpServerRequest";
import * as HttpServerResponse from "effect/http/HttpServerResponse";
import * as Option from "effect/Option";
import * as Record from "effect/Record";
import * as Stream from "effect/Stream";
import * as Str from "effect/String";

import { streamFlags } from "./stream-flags.ts";

const longestLoad = "5 seconds";

const refuse = (reason: Refusal) => {
  const { headers, json, status } = refusalFor(reason);

  return Effect.fail(HttpServerResponse.jsonUnsafe(json, { headers, status }));
};

const readBody = HttpServerRequest.HttpServerRequest.pipe(
  Effect.flatMap(({ text }) => text),
  Effect.provideService(
    HttpServerRequest.MaxBodySize,
    ByteSize.bytes(answers.longestBody)
  ),
  Effect.catchTag("HttpServerError", ({ reason }) =>
    refuse(
      "reason" in reason && reason.reason === "BodyTooLarge"
        ? "BodyTooLong"
        : "BodyMissing"
    )
  ),
  Effect.filterOrElse(
    (text) => new TextEncoder().encode(text).length <= answers.longestBody,
    () => refuse("BodyTooLong")
  ),
  Effect.flatMap((text) =>
    Effect.try({
      catch: () => "BodyInvalid" as const,
      try: () => readFlagsRequest(text),
    }).pipe(Effect.catch(refuse))
  )
);

/**
 * Answers the SDKs that have an SDK key.
 *
 * @param source - The newest flags.
 * @returns `handler` for a `Request`, and `httpHandler` for the HTTP modules of Effect. All answers end with `closed`.
 * @stability unstable
 */
export const handlersOf = ({
  closed,
  ready,
  refresh,
  rulesets,
  saved,
}: {
  /** Waits until the layer ends. */
  readonly closed: Effect.Effect<void>;
  /** Loads the flags if they are old. */
  readonly ready: Effect.Effect<void>;
  /** Loads the flags in any case, and tells if they are the newest now. */
  readonly refresh: Effect.Effect<boolean>;
  /** Emits the newest rules, and then each new version. */
  readonly rulesets: Stream.Stream<Ruleset>;
  readonly saved: () => SavedFlags;
}) => {
  const findKey = (hash: string) =>
    Arr.findFirst(Record.values(saved().sdkKeys), (key) => key.hash === hash);

  const openWith = Effect.fnUntraced(function* (secret: string) {
    if (!isSecret(secret)) {
      return yield* refuse("SdkKeyRejected");
    }

    const hash = yield* Effect.promise(() => hashOf(secret));

    yield* ready;

    const isCurrent =
      Option.isSome(findKey(hash)) ||
      (yield* refresh.pipe(
        Effect.timeoutOrElse({
          duration: longestLoad,
          orElse: () => Effect.succeed(false),
        })
      ));

    const key = findKey(hash);

    if (Option.isNone(key)) {
      const isCertain = isCurrent && saved().version > 0;

      return yield* refuse(isCertain ? "SdkKeyRejected" : "FlagsMissing");
    }

    return {
      kind: key.value.kind,
      send: (nextEvent: Parameters<typeof streamFlags>[1]) => {
        const allowed = rulesets.pipe(
          Stream.takeWhile(() => Option.isSome(findKey(hash))),
          Stream.interruptWhen(closed)
        );

        return HttpServerResponse.stream(
          streamFlags(allowed, nextEvent).pipe(Stream.encodeText),
          { headers: answers.stream }
        );
      },
    };
  });

  const answerFlags = Effect.gen(function* () {
    const { context, sdkKey } = yield* readBody;
    const { send } = yield* openWith(sdkKey);

    return send(eventsOfFlags(context));
  });

  const sendToServer = Effect.gen(function* () {
    const { headers } = yield* HttpServerRequest.HttpServerRequest;
    const authorization = headers["authorization"] ?? "";

    const { kind, send } = yield* openWith(
      Str.replace(authorization, /^Bearer /iu, "")
    );

    return kind === "server" ? send : yield* refuse("ServerKeyRequired");
  });

  const answerTo = {
    contexts: Effect.as(sendToServer, HttpServerResponse.empty()),
    flags: answerFlags,
    nothing: refuse("NotFound"),
    preflight: Effect.succeed(
      HttpServerResponse.empty({ headers: answers.preflight })
    ),
    rulesets: Effect.map(sendToServer, (send) => send(eventsOfRules())),
  };

  const httpHandler = Effect.gen(function* () {
    const request = yield* HttpServerRequest.HttpServerRequest;

    return yield* answerTo[subjectOf(request)];
  }).pipe(Effect.catch(Effect.succeed));

  return {
    httpHandler,
    handler: Effect.fnUntraced(function* (request: Request) {
      const context = yield* Effect.context();

      const response = yield* Effect.provideService(
        httpHandler,
        HttpServerRequest.HttpServerRequest,
        HttpServerRequest.fromWeb(request)
      );

      return HttpServerResponse.toWeb(response, { context });
    }),
  };
};

/**
 * Finds the `handler` of a service for the HTTP modules of Effect. Each layer that provides `Changes` has it too.
 *
 * It is not in the type of `Changes`, because these modules are unstable and `Changes` is not.
 *
 * @typeParam Id - The id of `Changes`.
 * @param changes - The service `Changes`.
 * @returns The service of the handler.
 * @stability unstable
 */
export const httpHandlerOf = <Id>(changes: {
  readonly key: string;
  readonly Identifier: Id;
}) =>
  Context.Service<
    Id,
    Effect.Effect<
      HttpServerResponse.HttpServerResponse,
      never,
      HttpServerRequest.HttpServerRequest
    >
  >()(`${changes.key}/HttpHandler`);
