import * as NodeHttpServer from "@effect/platform-node/NodeHttpServer";
import { assert } from "@effect/vitest";
import { SdkApi, SdkKeyAuth } from "@louver/api/sdk";
import { sdkApiLayer } from "@louver/api/sdk/routes";
import type { SdkKeyKind } from "@louver/contracts/sdk/key";
import type { SdkSecret } from "@louver/contracts/sdk/secret";
import { Flags } from "@louver/server/flags";
import { SdkKeys } from "@louver/server/sdk-keys";
import { onSqlite } from "@louver/server/test-databases";
import {
  Services,
  createShop,
  editFlag,
  named,
  outcomeOf,
  serving,
} from "@louver/server/test-shop";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as HttpApiClient from "effect/http-api/HttpApiClient";
import * as HttpApiMiddleware from "effect/http-api/HttpApiMiddleware";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientRequest from "effect/http/HttpClientRequest";
import * as HttpRouter from "effect/http/HttpRouter";
import * as HttpServerResponse from "effect/http/HttpServerResponse";
import * as HttpStatus from "effect/http/HttpStatus";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Queue from "effect/Queue";
import * as Stream from "effect/Stream";

const routeOfHost = HttpRouter.add(
  "GET",
  "/of-host",
  HttpServerResponse.text("host")
);

const App = HttpRouter.serve(Layer.merge(sdkApiLayer, routeOfHost), {
  disableListenLog: true,
  disableLogger: true,
}).pipe(Layer.provideMerge(NodeHttpServer.layerTest));

const clientFor = (secret: SdkSecret) =>
  HttpApiClient.make(SdkApi).pipe(
    Effect.provide(
      HttpApiMiddleware.layerClientSecurity(
        SdkKeyAuth,
        "bearer",
        Effect.succeed(secret)
      )
    )
  );

const openShop = Effect.fnUntraced(function* (kind: SdkKeyKind) {
  const keys = yield* SdkKeys;
  const shop = yield* createShop;
  const { environmentId, projectId } = shop.inProduction;

  const { secret } = yield* keys.create({
    ...named("app"),
    environmentId,
    kind,
    projectId,
  });

  return {
    ...shop,
    client: yield* clientFor(secret),
    secret,
  };
});

const received = <A, E>(stream: Stream.Stream<A, E>) =>
  Stream.toQueue(stream, { capacity: "unbounded" });

const takeFrom = <A, E>(queue: Queue.Dequeue<A, E>) =>
  Queue.take(queue).pipe(Effect.timeout("10 seconds"));

onSqlite(Layer.merge(Services, App), (it) => {
  it.effect("a server key gets the rules, and each change of them", () =>
    Effect.gen(function* () {
      const flags = yield* Flags;
      const { client, inProduction } = yield* openShop("server");
      const rulesets = yield* received(yield* client.rulesets());
      const first = yield* takeFrom(rulesets);

      yield* flags.saveConfig({
        ...inProduction,
        config: serving("beta"),
        expectedRevision: 0,
      });

      const second = yield* takeFrom(rulesets);

      assert.isFalse(first.flags["checkout"]?.on);

      assert.isTrue(second.flags["checkout"]?.on);

      assert.isAbove(second.version, first.version);
    })
  );

  it.effect("a client key only gets the values made for clients", () =>
    Effect.gen(function* () {
      const flags = yield* Flags;

      const { client, flag, inProduction, projectId } =
        yield* openShop("client");

      const values = yield* received(
        yield* client.flags({ payload: { context: { user: { key: "u1" } } } })
      );

      const hidden = yield* takeFrom(values);

      yield* flags.saveConfig({
        ...inProduction,
        config: serving("beta"),
        expectedRevision: 0,
      });

      yield* editFlag({ flagId: flag.id, projectId }, { clientSide: true });

      const shown = yield* takeFrom(values);

      assert.deepStrictEqual(hidden.flags, {});

      assert.deepStrictEqual(shown.flags, { checkout: { color: "red" } });

      assert.strictEqual(
        yield* outcomeOf(client.rulesets()),
        "ServerKeyRequired"
      );
    })
  );

  it.effect("a key works at once, and until somebody deletes it", () =>
    Effect.gen(function* () {
      const keys = yield* SdkKeys;
      const { client, inProduction } = yield* openShop("server");
      const { environmentId, projectId } = inProduction;

      yield* takeFrom(yield* received(yield* client.rulesets()));

      const ref = { environmentId, projectId };

      const { key, secret } = yield* keys.create({
        ...ref,
        ...named("second"),
        kind: "server",
      });

      const second = yield* clientFor(secret);
      const rulesets = yield* received(yield* second.rulesets());

      yield* takeFrom(rulesets);

      const early = yield* Queue.take(rulesets).pipe(
        Effect.timeoutOption("300 millis")
      );

      yield* keys.delete({ ...ref, sdkKeyId: key.id });

      assert.isTrue(Option.isNone(early));

      assert.strictEqual(yield* outcomeOf(takeFrom(rulesets)), "Done");

      assert.strictEqual(yield* outcomeOf(second.rulesets()), "SdkKeyRejected");
    })
  );

  it.effect("more browsers need no more timers", () =>
    Effect.gen(function* () {
      const { client } = yield* openShop("client");

      const connect = Effect.gen(function* () {
        const values = yield* client.flags({ payload: { context: {} } });

        yield* takeFrom(yield* received(values));
      });

      const countTimers = Effect.sync(() =>
        Arr.countBy(
          process.getActiveResourcesInfo(),
          (resource) => resource === "Timeout"
        )
      );

      yield* connect;

      const forOne = yield* countTimers;

      yield* Effect.repeat(connect, { times: 19 });

      assert.isBelow((yield* countTimers) - forOne, 10);
    })
  );

  it.effect("no proxy keeps the values or holds them back", () =>
    Effect.gen(function* () {
      const { secret } = yield* openShop("client");
      const http = yield* HttpClient.HttpClient;

      const { headers } = yield* HttpClientRequest.post(
        "/louver/sdk/flags"
      ).pipe(
        HttpClientRequest.bearerToken(secret),
        HttpClientRequest.bodyJsonUnsafe({ context: {} }),
        HttpClient.withScope(http).execute
      );

      assert.deepInclude(headers, {
        "cache-control": "no-store",
        "x-accel-buffering": "no",
      });
    })
  );

  it.effect("browsers of every origin may call it, but not the host", () =>
    Effect.gen(function* () {
      const http = yield* HttpClient.HttpClient;

      const preflight = yield* http.execute(
        HttpClientRequest.make("OPTIONS")("/louver/sdk/flags", {
          headers: {
            "access-control-request-headers": "authorization,content-type",
            "access-control-request-method": "POST",
            origin: "https://shop.example",
          },
        })
      );

      const rejected = yield* http.post("/louver/sdk/flags");
      const ofHost = yield* http.get("/of-host");

      assert.strictEqual(preflight.status, HttpStatus.fromLiteral("NoContent"));

      assert.deepInclude(preflight.headers, {
        "access-control-allow-headers": "authorization,content-type",
        "access-control-allow-origin": "*",
      });

      assert.strictEqual(
        rejected.status,
        HttpStatus.fromLiteral("Unauthorized")
      );

      assert.strictEqual(rejected.headers["access-control-allow-origin"], "*");

      assert.notProperty(ofHost.headers, "access-control-allow-origin");
    })
  );
});
