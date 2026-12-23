import { NodeHttpServer } from "@effect/platform-node";
import { assert, it } from "@effect/vitest";
import { Effect, Layer, Schema } from "effect";
import { HttpClient, HttpClientRequest, HttpRouter } from "effect/http";
import { Rpc, RpcGroup } from "effect/rpc";

import { serve } from "#worker/rpc/serve.ts";

const secret = "the password is 1234";

const Rpcs = RpcGroup.make(
  Rpc.make("crash", { payload: { times: Schema.Natural } })
);

const App = HttpRouter.serve(
  serve(Rpcs, "/rpc").pipe(
    Layer.provide(Rpcs.toLayer({ crash: () => Effect.die(new Error(secret)) }))
  ),
  { disableListenLog: true, disableLogger: true }
).pipe(Layer.provideMerge(NodeHttpServer.layerTest));

const answerTo = Effect.fnUntraced(function* (payload: string) {
  const client = yield* HttpClient.HttpClient;

  const { text } = yield* HttpClientRequest.post("/rpc").pipe(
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
      const answer = yield* answerTo('{"times":1}');

      assert.include(answer, "Internal server error");
      assert.include(answer, '"requestId":"1"');
      assert.notInclude(answer, secret);
    })
  );

  test.effect("says what is wrong with a payload", () =>
    Effect.gen(function* () {
      assert.include(yield* answerTo('{"times":"many"}'), "times");
    })
  );
});
