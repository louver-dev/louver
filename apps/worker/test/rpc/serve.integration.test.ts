import * as NodeHttpServer from "@effect/platform-node/NodeHttpServer";
import { assert, it } from "@effect/vitest";
import * as Arr from "effect/Array";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientRequest from "effect/http/HttpClientRequest";
import * as HttpRouter from "effect/http/HttpRouter";
import * as Layer from "effect/Layer";
import * as Queue from "effect/Queue";
import * as Rpc from "effect/rpc/Rpc";
import * as RpcGroup from "effect/rpc/RpcGroup";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import * as Str from "effect/String";
import type { WideEvent } from "evlog";
import { initLoggerLayer, loggerLayer, routerLayer } from "evlog/effect";

import { serve, serveStreams } from "#worker/rpc/serve.ts";

const secret = "the password is 1234";

class Logs extends Context.Service<Logs, Queue.Queue<WideEvent>>()(
  "@louver/worker/test/rpc/serve.integration.test/Logs"
) {
  static readonly layer = Layer.effect(this, Queue.unbounded<WideEvent>());
}

const Rpcs = RpcGroup.make(
  Rpc.make("crash", { payload: { times: Schema.Natural } })
);

const Streams = RpcGroup.make(
  Rpc.make("crashLater", {
    payload: { times: Schema.Natural },
    stream: true,
    success: Schema.Natural,
  })
);

const crash = Effect.die(new Error(secret));

const Logging = Logs.pipe(
  Effect.map((logs) =>
    Layer.merge(
      initLoggerLayer({
        drain: ({ event }) => {
          Queue.offerUnsafe(logs, event);
        },
        silent: true,
      }),
      loggerLayer()
    )
  ),
  Layer.unwrap
);

const App = HttpRouter.serve(
  Layer.merge(serve(Rpcs, "/rpc"), serveStreams(Streams, "/live")).pipe(
    Layer.provide([
      Rpcs.toLayer({ crash: () => crash }),
      Streams.toLayer({
        crashLater: ({ times }) =>
          Stream.concat(Stream.make(times), Stream.fromEffect(crash)),
      }),
      routerLayer(),
    ])
  ),
  { disableListenLog: true, disableLogger: true }
).pipe(
  Layer.provideMerge([NodeHttpServer.layerTest, Logging]),
  Layer.provideMerge(Logs.layer)
);

const send = Effect.fnUntraced(function* (path: string, body: string) {
  const client = yield* HttpClient.HttpClient;

  const { text } = yield* HttpClientRequest.post(path).pipe(
    HttpClientRequest.bodyText(body),
    client.execute
  );

  return yield* text;
});

const answerTo = (path: string, tag: string, payload: string) =>
  send(
    path,
    `{"_tag":"Request","headers":[],"id":"1","payload":${payload},"tag":"${tag}"}\n`
  );

it.layer(App)((test) => {
  test.effect("hides why a call crashed", () =>
    Effect.gen(function* () {
      const answer = yield* answerTo("/rpc", "crash", '{"times":1}');

      assert.include(answer, "Internal server error");

      assert.include(answer, '"requestId":"1"');

      assert.notInclude(answer, secret);
    })
  );

  test.effect("says what is wrong with a payload", () =>
    Effect.gen(function* () {
      const answer = yield* answerTo("/rpc", "crash", '{"times":"many"}');

      assert.include(answer, "times");
    })
  );

  test.effect("says how many calls a request can have", () =>
    Effect.gen(function* () {
      const line = '{"_tag":"Ping"}\n';

      assert.deepStrictEqual(
        [
          yield* send("/live", Str.repeat(line, 2)),
          yield* send("/rpc", Str.repeat(line, 101)),
        ],
        [
          "Send at most 1 call in one request.",
          "Send at most 100 calls in one request.",
        ]
      );
    })
  );

  test.effect("logs why a stream crashed after its first element", () =>
    Effect.gen(function* () {
      const logs = yield* Logs;

      yield* Queue.clear(logs);

      const answer = yield* answerTo("/live", "crashLater", '{"times":1}');
      const entries = yield* Queue.takeN(logs, 2);
      const [request, crashed] = entries;

      assert.include(answer, "Internal server error");

      assert.notInclude(answer, secret);

      assert.containSubset(request, { rpcs: [{ outcome: "streaming" }] });

      assert.containSubset(crashed, { error: { message: secret } });

      const ids = Arr.map(entries, ({ requestId = "none" }) => requestId);

      assert.lengthOf(Arr.dedupe(ids), 1);

      assert.notInclude(ids, "none");
    })
  );
});
