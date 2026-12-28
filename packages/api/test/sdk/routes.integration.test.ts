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
import * as Redacted from "effect/Redacted";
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
      const published = yield* client.rulesets({ headers: {} });
      const rulesets = yield* received(published);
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

  it.effect("a server that asks for changes gets everything only once", () =>
    Effect.gen(function* () {
      const flags = yield* Flags;
      const { client, inProduction } = yield* openShop("server");

      const published = yield* client.rulesets({
        headers: { "louver-changes-only": "true" },
      });

      const updates = yield* received(published);
      const first = yield* takeFrom(updates);

      yield* flags.saveConfig({
        ...inProduction,
        config: serving("beta"),
        expectedRevision: 0,
      });

      const second = yield* takeFrom(updates);

      assert.notProperty(first, "removed");

      assert.deepStrictEqual(second.removed, { flags: [], segments: [] });
    })
  );

  it.effect("a client key only gets the values made for clients", () =>
    Effect.gen(function* () {
      const flags = yield* Flags;

      const { client, flag, inProduction, projectId, secret } =
        yield* openShop("client");

      const evaluated = yield* client.flags({
        payload: { context: { user: { key: "u1" } }, sdkKey: secret },
      });

      const values = yield* received(evaluated);
      const hidden = yield* takeFrom(values);

      yield* flags.saveConfig({
        ...inProduction,
        config: serving("beta"),
        expectedRevision: 0,
      });

      yield* editFlag({ flagId: flag.id, projectId }, { clientSide: true });

      const shown = yield* takeFrom(values);

      const rulesetsOutcome = yield* outcomeOf(
        client.rulesets({ headers: {} })
      );

      assert.deepStrictEqual(hidden.flags, {});

      assert.deepStrictEqual(shown.flags, { checkout: { color: "red" } });

      assert.strictEqual(rulesetsOutcome, "ServerKeyRequired");
    })
  );

  it.effect("a key works at once, and until somebody deletes it", () =>
    Effect.gen(function* () {
      const keys = yield* SdkKeys;
      const { client, inProduction } = yield* openShop("server");
      const { environmentId, projectId } = inProduction;

      const publishedToFirst = yield* client.rulesets({ headers: {} });
      const rulesetsOfFirst = yield* received(publishedToFirst);

      yield* takeFrom(rulesetsOfFirst);

      const ref = { environmentId, projectId };

      const { key, secret } = yield* keys.create({
        ...ref,
        ...named("second"),
        kind: "server",
      });

      const second = yield* clientFor(secret);
      const publishedToSecond = yield* second.rulesets({ headers: {} });
      const rulesetsOfSecond = yield* received(publishedToSecond);

      yield* takeFrom(rulesetsOfSecond);

      const early = yield* Queue.take(rulesetsOfSecond).pipe(
        Effect.timeoutOption("300 millis")
      );

      yield* keys.delete({ ...ref, sdkKeyId: key.id });

      const openConnection = yield* outcomeOf(takeFrom(rulesetsOfSecond));
      const newConnection = yield* outcomeOf(second.rulesets({ headers: {} }));

      assert.isTrue(Option.isNone(early));

      assert.strictEqual(openConnection, "Done");

      assert.strictEqual(newConnection, "SdkKeyRejected");
    })
  );

  it.effect("more browsers need no more timers", () =>
    Effect.gen(function* () {
      const { client, secret } = yield* openShop("client");

      const connect = Effect.gen(function* () {
        const evaluated = yield* client.flags({
          payload: { context: {}, sdkKey: secret },
        });

        const values = yield* received(evaluated);

        yield* takeFrom(values);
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

      const forTwenty = yield* countTimers;

      assert.isBelow(forTwenty - forOne, 10);
    })
  );

  it.effect("a page of every origin gets its flags without a preflight", () =>
    Effect.gen(function* () {
      const { secret } = yield* openShop("client");
      const http = yield* HttpClient.HttpClient;

      const ask = (sdkKey: string) =>
        HttpClientRequest.post("/louver/sdk/flags", {
          headers: { origin: "https://shop.example" },
        }).pipe(
          HttpClientRequest.bodyText(
            `{"context":{},"sdkKey":"${sdkKey}"}`,
            "text/plain;charset=UTF-8"
          ),
          HttpClient.withScope(http).execute
        );

      const accepted = yield* secret.pipe(Redacted.value, ask);
      const rejected = yield* ask("wrong");
      const ofHost = yield* http.get("/of-host");

      assert.deepStrictEqual(
        [accepted.status, rejected.status],
        [HttpStatus.fromLiteral("Ok"), HttpStatus.fromLiteral("Unauthorized")]
      );

      assert.deepInclude(accepted.headers, {
        "access-control-allow-origin": "*",
        "cache-control": "no-store",
        "x-accel-buffering": "no",
      });

      assert.strictEqual(rejected.headers["access-control-allow-origin"], "*");

      assert.notProperty(ofHost.headers, "access-control-allow-origin");
    })
  );
});
