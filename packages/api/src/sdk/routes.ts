import { ServerKeyRequired } from "@louver/contracts/sdk/secret";
import { evaluateClientSide } from "@louver/core/evaluate";
import { Rulesets } from "@louver/server/rulesets";
import { SdkKeys } from "@louver/server/sdk-keys";
import * as Effect from "effect/Effect";
import * as Equal from "effect/Equal";
import * as HttpApiBuilder from "effect/http-api/HttpApiBuilder";
import * as HttpMiddleware from "effect/http/HttpMiddleware";
import * as HttpRouter from "effect/http/HttpRouter";
import * as HttpServerResponse from "effect/http/HttpServerResponse";
import * as Layer from "effect/Layer";
import * as Stream from "effect/Stream";

import { SdkApi, SdkKeyAuth } from "./contract.ts";
import { CurrentSdkKey } from "./current-key.ts";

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
            Stream.changesWith((left, right) => Equal.equals(left, right))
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

/** The routes for the SDKs. They accept requests from all origins. Each request needs an SDK key. */
export const sdkApiLayer = Layer.merge(
  HttpApiBuilder.layer(SdkApi).pipe(
    Layer.provide(handlers),
    Layer.provide(auth)
  ),
  HttpRouter.add("OPTIONS", "/louver/sdk/*", HttpServerResponse.empty())
).pipe(
  Layer.provide([fromEveryOrigin, pastEveryProxy]),
  Layer.provide([Rulesets.layer, Layer.fresh(SdkKeys.layer)])
);
