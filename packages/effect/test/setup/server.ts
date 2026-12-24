import * as NodeHttpServer from "@effect/platform-node/NodeHttpServer";
import { Management } from "@louver/effect/management";
import * as Louver from "@louver/effect/sqlite/node";
import { Name } from "@louver/effect/text";
import * as Effect from "effect/Effect";
import * as HttpRouter from "effect/http/HttpRouter";
import * as HttpServer from "effect/http/HttpServer";
import * as Layer from "effect/Layer";

import { App, shop } from "./shop.ts";

export const Server = HttpRouter.serve(Louver.routes, {
  disableListenLog: true,
  disableLogger: true,
}).pipe(Layer.provideMerge(NodeHttpServer.layerTest), Layer.provideMerge(App));

export const AppWithAudit = Louver.routes.pipe(
  Layer.provideMerge(Louver.layer({ ...shop, audit: true, file: ":memory:" })),
  Layer.provide([HttpRouter.layer, HttpServer.layerServices])
);

export const createKey = Effect.fnUntraced(function* (
  kind: "client" | "server"
) {
  const { environmentByKey, sdkKeys } = yield* Management;
  const ref = yield* environmentByKey(shop);

  const { key, secret } = yield* sdkKeys.create({
    ...ref,
    kind,
    name: Name.make("Shop"),
  });

  return {
    deleteKey: sdkKeys.delete({ ...ref, sdkKeyId: key.id }),
    sdkKey: secret,
  };
});
