import * as NodeHttpServer from "@effect/platform-node/NodeHttpServer";
import * as Louver from "@louver/effect/Louver";
import * as LouverHttp from "@louver/effect/LouverHttp";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientRequest from "effect/http/HttpClientRequest";
import * as HttpRouter from "effect/http/HttpRouter";
import * as HttpServer from "effect/http/HttpServer";
import * as HttpServerRequest from "effect/http/HttpServerRequest";
import * as HttpServerResponse from "effect/http/HttpServerResponse";
import * as Layer from "effect/Layer";
import * as Logger from "effect/Logger";
import * as Stream from "effect/Stream";

import { Flags, color, createMemory } from "./app.ts";
import { showAll } from "./louver-server.ts";
import { createKeys } from "./sdk.ts";

/** The flags of a second environment. */
export class Staging extends Louver.Service<Staging>()("test/Staging") {}

const shopRoutes = Layer.merge(
  HttpRouter.add("GET", "/", HttpServerResponse.text("the shop")),
  LouverHttp.flagRoutes(Flags)
);

/** A middleware that reads the body of each request. */
export const ReadBodies = HttpRouter.middleware(
  (answer) =>
    HttpServerRequest.HttpServerRequest.pipe(
      Effect.flatMap(({ text }) => Effect.orDie(text)),
      Effect.andThen(answer)
    ),
  { global: true }
);

/** Starts a web server of an app. `paint` changes the flag `color` for everyone, and `log` has what the app logged. */
export const startShop = Effect.fnUntraced(function* ({
  routes = shopRoutes,
}: {
  readonly routes?: typeof shopRoutes;
} = {}) {
  const { database } = createMemory();
  const log: string[] = [];

  const Log = Logger.layer([
    Logger.make(({ message }) => {
      log.push(showAll(message));
    }),
  ]);

  const context = yield* Layer.build(
    HttpRouter.serve(routes, { disableListenLog: true }).pipe(
      Layer.provideMerge(Flags.layer({ database })),
      Layer.provideMerge(NodeHttpServer.layerTest),
      Layer.provide(Log)
    )
  );

  const people = Context.get(context, Flags.Changes).as({
    id: "17",
    role: "admin",
  });

  yield* people.serve(color, "red");

  yield* people.changeFlag(color, (flag) => ({ ...flag, clientSide: true }));

  return {
    log,
    http: Context.get(context, HttpClient.HttpClient),
    keys: yield* createKeys(people),
    paint: (value: string) => people.serve(color, value, { replace: true }),
    url: HttpServer.formatAddress(
      Context.get(context, HttpServer.HttpServer).address
    ),
  };
});

/** Asks for the values of a user without attributes, and reads the first event. */
export const fetchValues = Effect.fnUntraced(function* (
  http: HttpClient.HttpClient,
  sdkKey: string,
  prefix = ""
) {
  const { status, stream } = yield* HttpClientRequest.post(
    `${prefix}/louver/sdk/v1/flags`
  ).pipe(
    HttpClientRequest.bodyText(`{"context":{},"sdkKey":"${sdkKey}"}`),
    http.execute
  );

  const event = yield* stream.pipe(
    Stream.decodeText,
    Stream.take(1),
    Stream.mkString
  );

  return { event, status };
});
