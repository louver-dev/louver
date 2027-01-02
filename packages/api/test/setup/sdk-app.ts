import * as NodeHttpServer from "@effect/platform-node/NodeHttpServer";
import { SdkApi, SdkKeyAuth } from "@louver/api/sdk";
import { sdkApiLayer } from "@louver/api/sdk/routes";
import type { SdkKeyKind } from "@louver/contracts/sdk/key";
import type { SdkSecret } from "@louver/contracts/sdk/secret";
import { SdkKeys } from "@louver/server/sdk-keys";
import { createShop, named } from "@louver/server/test-shop";
import * as Effect from "effect/Effect";
import * as HttpApiClient from "effect/http-api/HttpApiClient";
import * as HttpApiMiddleware from "effect/http-api/HttpApiMiddleware";
import * as HttpRouter from "effect/http/HttpRouter";
import * as HttpServerResponse from "effect/http/HttpServerResponse";
import * as Layer from "effect/Layer";
import * as Queue from "effect/Queue";
import * as Stream from "effect/Stream";

const routeOfHost = HttpRouter.add(
  "GET",
  "/of-host",
  HttpServerResponse.text("host")
);

/** The routes for the SDKs, in an app that also has a route of its own at `/of-host`. */
export const App = HttpRouter.serve(Layer.merge(sdkApiLayer, routeOfHost), {
  disableListenLog: true,
  disableLogger: true,
}).pipe(Layer.provideMerge(NodeHttpServer.layerTest));

/** An SDK with this key. */
export const clientFor = (secret: SdkSecret) =>
  HttpApiClient.make(SdkApi).pipe(
    Effect.provide(
      HttpApiMiddleware.layerClientSecurity(
        SdkKeyAuth,
        "bearer",
        Effect.succeed(secret)
      )
    )
  );

/** A shop with an SDK key of this kind for production. */
export const openShop = Effect.fnUntraced(function* (kind: SdkKeyKind) {
  const keys = yield* SdkKeys;
  const shop = yield* createShop;
  const { environmentId, projectId } = shop.inProduction;

  const { key, secret } = yield* keys.create({
    ...named("app"),
    environmentId,
    kind,
    projectId,
  });

  return {
    ...shop,
    client: yield* clientFor(secret),
    secret,
    sdkKeyId: key.id,
  };
});

/** Collects the events of an answer, until the test ends. */
export const received = <A, E>(stream: Stream.Stream<A, E>) =>
  Stream.toQueue(stream, { capacity: "unbounded" });

/** Waits for the next event. */
export const takeFrom = <A, E>(queue: Queue.Dequeue<A, E>) =>
  Queue.take(queue).pipe(Effect.timeout("10 seconds"));
