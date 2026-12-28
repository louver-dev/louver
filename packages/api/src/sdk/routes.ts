import { ServerKeyRequired } from "@louver/contracts/sdk/secret";
import { Rulesets } from "@louver/server/rulesets";
import { SdkKeys } from "@louver/server/sdk-keys";
import * as Effect from "effect/Effect";
import * as HttpApiBuilder from "effect/http-api/HttpApiBuilder";
import * as HttpMiddleware from "effect/http/HttpMiddleware";
import * as HttpRouter from "effect/http/HttpRouter";
import * as HttpServerResponse from "effect/http/HttpServerResponse";
import * as Layer from "effect/Layer";
import * as Stream from "effect/Stream";

import { SdkApi, SdkKeyAuth } from "./contract.ts";
import { CurrentSdkKey } from "./current-key.ts";
import { sdkResponses } from "./events.ts";

const auth = Layer.effect(
  SdkKeyAuth,
  Effect.gen(function* () {
    const { authenticate } = yield* SdkKeys;

    return SdkKeyAuth.of({
      bearer: (response, { credential }) =>
        Effect.provideServiceEffect(
          response,
          CurrentSdkKey,
          authenticate(credential)
        ),
    });
  })
);

const handlers = HttpApiBuilder.group(
  SdkApi,
  "sdk",
  Effect.fnUntraced(function* (group) {
    const { changes } = yield* Rulesets;
    const keys = yield* SdkKeys;
    const respondWith = yield* sdkResponses;

    const rulesetsOf = (key: typeof CurrentSdkKey.Service) =>
      changes(key.environmentId).pipe(
        Stream.catchTag("EnvironmentNotFound", () => Stream.empty),
        Stream.interruptWhen(keys.awaitDeletion(key))
      );

    return group.handleAll({
      flags: ({ payload }) =>
        Effect.map(keys.authenticate(payload.sdkKey), (key) =>
          respondWith.flags(rulesetsOf(key), payload.context)
        ),
      rulesets: ({ headers }) =>
        Effect.flatMap(CurrentSdkKey, (key) =>
          key.kind === "server"
            ? Effect.succeed(
                respondWith.rulesets(rulesetsOf(key), {
                  changesOnly: headers["louver-changes-only"] === "true",
                })
              )
            : new ServerKeyRequired()
        ),
    });
  })
);

const fromEveryOrigin = HttpRouter.middleware(HttpMiddleware.cors()).layer;

const pastEveryProxy = HttpRouter.middleware((response) =>
  Effect.map(
    response,
    HttpServerResponse.setHeaders({
      "cache-control": "no-store",
      "x-accel-buffering": "no",
    })
  )
).layer;

/** The routes for the SDKs. They accept requests from all origins. Each request needs an SDK key. */
export const sdkApiLayer = HttpApiBuilder.layer(SdkApi).pipe(
  Layer.provide(handlers),
  Layer.provide(auth),
  Layer.provide([fromEveryOrigin, pastEveryProxy]),
  Layer.provide([Rulesets.layer, Layer.fresh(SdkKeys.layer)])
);
