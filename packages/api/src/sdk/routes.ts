import { ServerKeyRequired } from "@louver/contracts/sdk/secret";
import { refusalFor } from "@louver/core/sdk/requests";
import { Attributes } from "@louver/server/attributes";
import { Rulesets } from "@louver/server/rulesets";
import { SdkKeys } from "@louver/server/sdk-keys";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as HttpApiBuilder from "effect/http-api/HttpApiBuilder";
import * as HttpMiddleware from "effect/http/HttpMiddleware";
import * as HttpRouter from "effect/http/HttpRouter";
import * as HttpServerResponse from "effect/http/HttpServerResponse";
import * as Layer from "effect/Layer";
import * as Stream from "effect/Stream";

import { pastEveryProxy } from "#api/http/past-every-proxy.ts";

import { SdkApi, SdkKeyAuth } from "./contract.ts";
import { CurrentSdkKey } from "./current-key.ts";
import { describedIn } from "./described-in.ts";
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
    const { describe } = yield* Attributes;
    const keys = yield* SdkKeys;
    const respondWith = yield* sdkResponses;

    const rulesetsOf = (key: typeof CurrentSdkKey.Service) =>
      changes(key.environmentId).pipe(
        Stream.catchTag("EnvironmentNotFound", () => Stream.empty),
        Stream.interruptWhen(keys.awaitDeletion(key))
      );

    const serverKey = Effect.filterOrElse(
      CurrentSdkKey,
      ({ kind }) => kind === "server",
      () => new ServerKeyRequired()
    );

    return group.handleAll({
      describedRulesets: Effect.fnUntraced(function* ({ request }) {
        const key = yield* serverKey;

        const problems = yield* describedIn(request, (contexts) =>
          describe(key.environmentId, contexts)
        );

        return respondWith.rulesets(rulesetsOf(key), problems);
      }),
      flags: ({ payload }) =>
        Effect.map(keys.authenticate(payload.sdkKey), (key) =>
          respondWith.flags(rulesetsOf(key), payload.context)
        ),
      rulesets: () =>
        Effect.map(serverKey, (key) => respondWith.rulesets(rulesetsOf(key))),
    });
  })
);

const { json, status } = refusalFor("NotFound");

const unknownAddress = Layer.mergeAll(
  ...Arr.map(["GET", "POST"] as const, (method) =>
    HttpRouter.add(
      method,
      "/louver/sdk/*",
      HttpServerResponse.jsonUnsafe(json, { status })
    )
  )
);

const fromEveryOrigin = HttpRouter.middleware(HttpMiddleware.cors()).layer;

/** The routes for the SDKs. They accept requests from all origins. Each request needs an SDK key. Other addresses for SDKs get an answer that a browser can read, so an SDK with another version can say what is wrong. */
export const sdkApiLayer = HttpApiBuilder.layer(SdkApi).pipe(
  Layer.provide(handlers),
  Layer.provide(auth),
  Layer.merge(unknownAddress),
  Layer.provide([fromEveryOrigin, pastEveryProxy]),
  Layer.provide([Attributes.layer, Rulesets.layer, Layer.fresh(SdkKeys.layer)])
);
