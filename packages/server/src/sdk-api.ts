import { CurrentSdkKey, SdkApi, SdkKeyAuth } from "@louver/contracts/sdk-api";
import { ServerKeyRequired } from "@louver/contracts/sdk-secret";
import { evaluateClientSide } from "@louver/core/evaluate";
import { Effect, Equal, Layer, Stream } from "effect";
import { HttpMiddleware, HttpRouter, HttpServerResponse } from "effect/http";
import { HttpApiBuilder } from "effect/http-api";

import { Rulesets } from "#server/rulesets.ts";
import { SdkKeys } from "#server/sdk-keys.ts";

const auth = Layer.effect(
  SdkKeyAuth,
  Effect.map(SdkKeys, ({ authenticate }) => ({
    bearer: (response, { credential }) =>
      Effect.provideServiceEffect(
        response,
        CurrentSdkKey,
        authenticate(credential)
      ),
  }))
);

const handlers = HttpApiBuilder.group(
  SdkApi,
  "sdk",
  Effect.fnUntraced(function* (group) {
    const rulesets = yield* Rulesets;
    const keys = yield* SdkKeys;

    const rulesetsOfKey = Effect.map(CurrentSdkKey, (key) =>
      rulesets.changes(key.environmentId).pipe(
        Stream.catchTag("EnvironmentNotFound", () => Stream.empty),
        Stream.interruptWhen(keys.awaitDeletion(key))
      )
    );

    return group.handleAll({
      flags: ({ payload }) =>
        Effect.map(rulesetsOfKey, (stream) =>
          stream.pipe(
            Stream.map((ruleset) =>
              evaluateClientSide(ruleset, payload.context)
            ),
            Stream.changesWith((left, right) =>
              Equal.equals(left.flags, right.flags)
            )
          )
        ),
      rulesets: () =>
        Effect.flatMap(CurrentSdkKey, ({ kind }) =>
          kind === "server" ? rulesetsOfKey : new ServerKeyRequired()
        ),
    });
  })
);

const fromEveryOrigin = HttpRouter.middleware(
  HttpMiddleware.cors({
    allowedHeaders: ["authorization", "content-type"],
    allowedMethods: ["GET", "POST"],
    maxAge: 86_400,
  })
).layer;

const pastEveryProxy = HttpRouter.middleware((response) =>
  Effect.map(
    response,
    HttpServerResponse.setHeaders({
      "cache-control": "no-store",
      "x-accel-buffering": "no",
    })
  )
).layer;

/** The routes that the SDKs call. Browsers of every origin may call them, because a key is needed anyway. */
export const sdkApiLayer = Layer.merge(
  HttpApiBuilder.layer(SdkApi).pipe(
    Layer.provide(handlers),
    Layer.provide(auth)
  ),
  HttpRouter.add("OPTIONS", "/louver/sdk/*", HttpServerResponse.empty())
).pipe(
  Layer.provide([fromEveryOrigin, pastEveryProxy]),
  Layer.provide([Rulesets.layer, SdkKeys.layer])
);
