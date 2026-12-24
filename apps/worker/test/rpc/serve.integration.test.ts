import * as NodeHttpServer from "@effect/platform-node/NodeHttpServer";
import { assert, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientRequest from "effect/http/HttpClientRequest";
import * as HttpRouter from "effect/http/HttpRouter";
import * as Layer from "effect/Layer";
import * as Rpc from "effect/rpc/Rpc";
import * as RpcGroup from "effect/rpc/RpcGroup";
import * as Schema from "effect/Schema";

import { serve } from "../../src/rpc/serve.ts";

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
