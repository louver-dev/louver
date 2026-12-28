import * as NodeHttpServer from "@effect/platform-node/NodeHttpServer";
import { Flags } from "@louver/effect";
import * as Config from "effect/Config";
import * as Effect from "effect/Effect";
import * as HttpRouter from "effect/http/HttpRouter";
import * as HttpServer from "effect/http/HttpServer";
import type * as HttpServerRequest from "effect/http/HttpServerRequest";
import type * as HttpServerResponse from "effect/http/HttpServerResponse";
import * as Layer from "effect/Layer";
import * as Redacted from "effect/Redacted";
import * as Str from "effect/String";

export const unknownKey = Redacted.make(`louver_server_${Str.repeat("a", 43)}`);

export const connect = Effect.fnUntraced(function* (sdkKey: Redacted.Redacted) {
  const url = yield* HttpServer.addressFormattedWith(Effect.succeed);

  const appContext = yield* Layer.build(
    Flags.layerRemote({ sdkKey: Config.succeed(sdkKey), url })
  );

  return yield* Flags.pipe(Effect.provideContext(appContext));
});

export const answering = (
  answer:
    | Effect.Effect<
        HttpServerResponse.HttpServerResponse,
        never,
        HttpServerRequest.HttpServerRequest
      >
    | HttpServerResponse.HttpServerResponse
) =>
  HttpRouter.serve(HttpRouter.add("GET", "/louver/sdk/rulesets", answer), {
    disableListenLog: true,
    disableLogger: true,
  }).pipe(Layer.provideMerge(NodeHttpServer.layerTest));
