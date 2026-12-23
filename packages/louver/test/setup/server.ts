import { NodeHttpServer } from "@effect/platform-node";
import { Effect, Layer } from "effect";
import { HttpRouter, HttpServer } from "effect/http";
import * as Embedded from "louver/embedded";
import { Management, auditLayer } from "louver/management";
import * as Sqlite from "louver/sqlite/node";
import { Name } from "louver/text";

import { shop } from "./shop.ts";

const InMemory = Sqlite.layerFromFile(":memory:");

export const Louver = HttpRouter.serve(Embedded.routes, {
  disableListenLog: true,
  disableLogger: true,
}).pipe(
  Layer.provideMerge(NodeHttpServer.layerTest),
  Layer.provideMerge(Embedded.layer(shop)),
  Layer.provideMerge(Management.layer),
  Layer.provideMerge(InMemory)
);

export const LouverWithAudit = Management.layer.pipe(
  Layer.provide(auditLayer),
  Layer.provideMerge(Layer.merge(Embedded.layer(shop), Embedded.routes)),
  Layer.provideMerge(InMemory),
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
