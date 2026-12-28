import * as NodeHttpServer from "@effect/platform-node/NodeHttpServer";
import { Flags } from "@louver/effect";
import * as Arr from "effect/Array";
import * as Config from "effect/Config";
import * as Effect from "effect/Effect";
import * as HttpRouter from "effect/http/HttpRouter";
import * as HttpServer from "effect/http/HttpServer";
import * as HttpServerResponse from "effect/http/HttpServerResponse";
import * as Layer from "effect/Layer";
import * as Redacted from "effect/Redacted";
import * as Stream from "effect/Stream";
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
    | Effect.Effect<HttpServerResponse.HttpServerResponse>
    | HttpServerResponse.HttpServerResponse
) =>
  HttpRouter.serve(HttpRouter.add("GET", "/louver/sdk/rulesets", answer), {
    disableListenLog: true,
    disableLogger: true,
  }).pipe(Layer.provideMerge(NodeHttpServer.layerTest));

export const flagServing = (key: string, value: string) =>
  `"${key}":{"clientSide":false,"fallthrough":{"type":"variant","variant":"only"},"offVariant":"only","on":true,"rules":[],"salt":"salt","targets":[],"variants":[{"id":"only","value":"${value}"}]}`;

const rulesServing = (version: number, value: string) =>
  `{"flags":{${flagServing("color", value)}},"segments":{},"version":${version}}`;

export const rulesetServing = (version: number, value: string) =>
  `data: ${rulesServing(version, value)}\n\n`;

const mebibyteOfBlanks = Str.repeat(" ", 1024 * 1024);

/** Answers with rules of this size. The flag `color` has the value `loaded`. */
export const rulesetOfSize = (mebibytes: number) =>
  HttpServerResponse.stream(
    Stream.make("data: ").pipe(
      Stream.concat(
        Stream.fromIterable(Arr.replicate(mebibyteOfBlanks, mebibytes))
      ),
      Stream.concat(Stream.make(`${rulesServing(1, "loaded")}\n\n`)),
      Stream.concat(Stream.never),
      Stream.encodeText
    ),
    { contentType: "text/event-stream" }
  );
