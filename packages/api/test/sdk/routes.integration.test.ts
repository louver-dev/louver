import * as NodeHttpServer from "@effect/platform-node/NodeHttpServer";
import { assert } from "@effect/vitest";
import { SdkApi, SdkKeyAuth } from "@louver/api/sdk";
import { sdkApiLayer } from "@louver/api/sdk/routes";
import type { SdkKeyKind } from "@louver/contracts/sdk/key";
import type { SdkSecret } from "@louver/contracts/sdk/secret";
import { Database } from "@louver/db/database";
import { SdkKeys } from "@louver/server/sdk-keys";
import { onSqlite } from "@louver/server/test-databases";
import {
  Services,
  createShop,
  editFlag,
  named,
  outcomeOf,
  serveFirst,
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

const planWith = (length: number) =>
  `{"user":{"plan":["${Arr.join(Arr.replicate("a", length), "")}"]}}`;

const manyValues = `{"user":{"plan":[${Arr.join(
  Arr.makeBy(2001, (index) => `"${index}"`),
  ","
)}]}}`;

const received = <A, E>(stream: Stream.Stream<A, E>) =>
  Stream.toQueue(stream, { capacity: "unbounded" });

const takeFrom = <A, E>(queue: Queue.Dequeue<A, E>) =>
  Queue.take(queue).pipe(Effect.timeout("10 seconds"));

onSqlite(Layer.merge(Services, App), (it) => {
  it.effect("a server key gets the rules once, and then only the changes", () =>
    Effect.gen(function* () {
      const { client, inProduction } = yield* openShop("server");
      const published = yield* client.rulesets();
      const rulesets = yield* received(published);
      const first = yield* takeFrom(rulesets);

      yield* serveFirst(inProduction, "beta");

      const second = yield* takeFrom(rulesets);

      assert.isFalse(first.flags["checkout"]?.on);

      assert.notProperty(first, "removed");

      assert.isTrue(second.flags["checkout"]?.on);

      assert.deepStrictEqual(second.removed, { flags: [], segments: [] });

      assert.isAbove(second.version, first.version);
    })
  );

  it.effect("a client key only gets the values made for clients", () =>
    Effect.gen(function* () {
      const { client, flag, inProduction, projectId, secret } =
        yield* openShop("client");

      const evaluated = yield* client.flags({
        payload: { context: { user: { key: "u1" } }, sdkKey: secret },
      });

      const values = yield* received(evaluated);
      const hidden = yield* takeFrom(values);

      yield* serveFirst(inProduction, "beta");

      yield* editFlag({ flagId: flag.id, projectId }, { clientSide: true });

      const shown = yield* takeFrom(values);

      const rulesetsOutcome = yield* outcomeOf(client.rulesets());

      assert.deepStrictEqual(hidden, { flags: {} });

      assert.deepStrictEqual(shown, {
        flags: { checkout: { color: "red" } },
        removed: [],
      });

      assert.strictEqual(rulesetsOutcome, "ServerKeyRequired");
    })
  );

  it.effect("a server key says which attributes the users have", () =>
    Effect.gen(function* () {
      const db = yield* Database;
      const { attributes } = db.tables;
      const { client, projectId } = yield* openShop("server");

      yield* client.contexts({ payload: { user: { plan: ["free", "pro"] } } });

      const rows = yield* db.select().from(attributes);

      const values = Arr.flatMap(rows, (row) =>
        row.projectId === projectId ? [row.value] : []
      );

      assert.sameMembers(values, ["free", "pro"]);
    })
  );

  it.effect.each<{
    readonly body: string;
    readonly kind?: SdkKeyKind;
    readonly status: Parameters<typeof HttpStatus.fromLiteral>[0];
  }>([
    { body: '{"user":{"seats":"number"}}', status: "NoContent" },
    { body: '{"user":{"seats":"integer"}}', status: "BadRequest" },
    { body: '{"user":{"plan":[]}}', status: "BadRequest" },
    { body: '{"user":{"key":"text"}}', status: "BadRequest" },
    { body: planWith(256), status: "NoContent" },
    { body: planWith(257), status: "BadRequest" },
    {
      body: '{"user":{"seats":"number"}}',
      kind: "client",
      status: "Forbidden",
    },
    { body: manyValues, status: "Conflict" },
  ])(
    "a description of the users can get the answer $status",
    ({ body, kind = "server", status }) =>
      Effect.gen(function* () {
        const http = yield* HttpClient.HttpClient;
        const { secret } = yield* openShop(kind);

        const answer = yield* HttpClientRequest.put(
          "/louver/sdk/v1/contexts"
        ).pipe(
          HttpClientRequest.bearerToken(secret),
          HttpClientRequest.bodyText(body, "application/json"),
          HttpClient.withScope(http).execute
        );

        assert.strictEqual(answer.status, HttpStatus.fromLiteral(status));
      })
  );

  it.effect("a key works at once, and until somebody deletes it", () =>
    Effect.gen(function* () {
      const keys = yield* SdkKeys;
      const { client, inProduction } = yield* openShop("server");
      const { environmentId, projectId } = inProduction;

      const publishedToFirst = yield* client.rulesets();
      const rulesetsOfFirst = yield* received(publishedToFirst);

      yield* takeFrom(rulesetsOfFirst);

      const ref = { environmentId, projectId };

      const { key, secret } = yield* keys.create({
        ...ref,
        ...named("second"),
        kind: "server",
      });

      const second = yield* clientFor(secret);
      const publishedToSecond = yield* second.rulesets();
      const rulesetsOfSecond = yield* received(publishedToSecond);

      yield* takeFrom(rulesetsOfSecond);

      const early = yield* Queue.take(rulesetsOfSecond).pipe(
        Effect.timeoutOption("300 millis")
      );

      yield* keys.delete({ ...ref, sdkKeyId: key.id });

      const openConnection = yield* outcomeOf(takeFrom(rulesetsOfSecond));
      const newConnection = yield* outcomeOf(second.rulesets());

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

  it.effect.each(["/louver/sdk/rulesets", "/louver/sdk/v9/flags"])(
    "a page of every origin learns that nothing answers at %s",
    (address) =>
      Effect.gen(function* () {
        const http = yield* HttpClient.HttpClient;

        const { headers, status, text } = yield* HttpClientRequest.post(
          address,
          { headers: { origin: "https://shop.example" } }
        ).pipe(HttpClient.withScope(http).execute);

        const body = yield* text;

        assert.strictEqual(status, HttpStatus.fromLiteral("NotFound"));

        assert.strictEqual(headers["access-control-allow-origin"], "*");

        assert.include(body, "/louver/sdk/v1/flags");
      })
  );

  it.effect("a page of every origin gets its flags without a preflight", () =>
    Effect.gen(function* () {
      const { secret } = yield* openShop("client");
      const http = yield* HttpClient.HttpClient;

      const ask = (sdkKey: string) =>
        HttpClientRequest.post("/louver/sdk/v1/flags", {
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
