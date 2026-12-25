import * as NodeHttpServer from "@effect/platform-node/NodeHttpServer";
import { assert, it } from "@effect/vitest";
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
import type { WideEvent } from "evlog";
import { initLoggerLayer, loggerLayer, routerLayer } from "evlog/effect";

import { serve, serveStreams } from "../../src/rpc/serve.ts";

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
  Rpc.make("crash", {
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
        crash: ({ times }) =>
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

const answerTo = Effect.fnUntraced(function* (path: string, payload: string) {
  const client = yield* HttpClient.HttpClient;

  const { text } = yield* HttpClientRequest.post(path).pipe(
    HttpClientRequest.bodyText(
      `{"_tag":"Request","headers":[],"id":"1","payload":${payload},"tag":"crash"}\n`
    ),
    client.execute
  );

  return yield* text;
});

it.layer(App)((test) => {
  test.effect("hides why a call crashed", () =>
    Effect.gen(function* () {
      const answer = yield* answerTo("/rpc", '{"times":1}');

      assert.include(answer, "Internal server error");

      assert.include(answer, '"requestId":"1"');

      assert.notInclude(answer, secret);
    })
  );

  test.effect("says what is wrong with a payload", () =>
    Effect.gen(function* () {
      assert.include(yield* answerTo("/rpc", '{"times":"many"}'), "times");
    })
  );

  test.effect("logs why a stream crashed after its first element", () =>
    Effect.gen(function* () {
      const logs = yield* Logs;

      yield* Queue.clear(logs);

      const answer = yield* answerTo("/live", '{"times":1}');
      const [request, crashed] = yield* Queue.takeN(logs, 2);

      assert.include(answer, "Internal server error");

      assert.notInclude(answer, secret);

      assert.containSubset(request, { rpcs: [{ outcome: "streaming" }] });

      assert.containSubset(crashed, { error: { message: secret } });
    })
  );
});
