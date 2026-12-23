import assert from "node:assert/strict";

import { layer } from "@louver/db/durable-object";
import type { DurableObject } from "@louver/db/test-durable-object";
import { durableObject } from "@louver/db/test-durable-object";
import { outcomeOf } from "@louver/server/test-shop";
import * as Effect from "effect/Effect";
import * as FetchHttpClient from "effect/http/FetchHttpClient";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientRequest from "effect/http/HttpClientRequest";
import * as HttpEffect from "effect/http/HttpEffect";
import * as HttpRouter from "effect/http/HttpRouter";
import * as HttpServer from "effect/http/HttpServer";
import * as HttpStatus from "effect/http/HttpStatus";
import * as Layer from "effect/Layer";
import * as Record from "effect/Record";

import {
  Owner,
  baseUrl,
  Routes,
  installationWith,
  invite,
  join,
  openBrowser,
} from "./installation.ts";

const Client = Layer.effect(
  HttpClient.HttpClient,
  Effect.gen(function* () {
    const client = yield* HttpClient.HttpClient;

    const handle = HttpEffect.toWebHandler(
      yield* HttpRouter.toHttpEffect(Routes)
    );

    return client.pipe(
      HttpClient.mapRequest(HttpClientRequest.prependUrl(baseUrl)),
      HttpClient.transformResponse(
        Effect.provideService(FetchHttpClient.Fetch, (...request) =>
          handle(new Request(...request))
        )
      )
    );
  })
).pipe(Layer.provide([FetchHttpClient.layer, HttpServer.layerServices]));

const Installation = Owner.layer.pipe(
  Layer.provideMerge(installationWith(Client)),
  Layer.provide(layer)
);

const badRequest = HttpStatus.fromLiteral("BadRequest");
const ok = HttpStatus.fromLiteral("Ok");

const tests = {
  "a new user joins with a link and signs in": Effect.gen(function* () {
    const { rpc: askOwner, user: owner } = yield* Owner;
    const { rpc, user } = yield* join();

    assert.deepEqual(yield* rpc("users.current", undefined), user);
    assert.deepEqual(yield* askOwner("users.list", undefined), [owner, user]);
  }),

  "one of two browsers with the same link sets the password": Effect.gen(
    function* () {
      const { link, setPassword } = yield* invite();
      const other = yield* openBrowser();

      const statuses = yield* Effect.all(
        [setPassword(link), other.setPassword(link)],
        { concurrency: "unbounded" }
      );

      assert.deepEqual(new Set(statuses), new Set([badRequest, ok]));
    }
  ),

  "one owner stays when both leave at the same time": Effect.gen(function* () {
    const owners = [yield* Owner, yield* join("owner")];

    const outcomes = yield* Effect.forEach(
      owners,
      ({ rpc, user }) =>
        outcomeOf(rpc("users.setOwner", { owner: false, userId: user.id })),
      { concurrency: "unbounded" }
    );

    assert.deepEqual(outcomes.toSorted(), ["LastOwner", "Success"]);
  }),
};

export const Louver: DurableObject = durableObject(
  Record.map(tests, Effect.provide(Installation))
);
