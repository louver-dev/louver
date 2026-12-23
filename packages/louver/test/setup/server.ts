import { NodeHttpServer } from "@effect/platform-node";
import { Effect, Layer } from "effect";
import { HttpRouter } from "effect/http";
import * as Embedded from "louver/embedded";
import { Management } from "louver/management";
import * as Sqlite from "louver/sqlite/node";
import { Name } from "louver/text";

import { shop } from "./shop.ts";

export const Louver = HttpRouter.serve(Embedded.routes, {
  disableListenLog: true,
  disableLogger: true,
}).pipe(
  Layer.provideMerge(NodeHttpServer.layerTest),
  Layer.provideMerge(Embedded.layer(shop)),
  Layer.provideMerge(Management.layer),
  Layer.provideMerge(Sqlite.layerFromFile(":memory:"))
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
