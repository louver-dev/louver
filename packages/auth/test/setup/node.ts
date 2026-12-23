import { NodeHttpServer } from "@effect/platform-node";
import { Layer } from "effect";
import { HttpRouter } from "effect/http";

import { Owner, Routes, installationWith } from "./installation.ts";

export const Installation = installationWith(
  HttpRouter.serve(Routes, {
    disableListenLog: true,
    disableLogger: true,
  }).pipe(Layer.provideMerge(NodeHttpServer.layerTest))
);

export const InstallationWithOwner = Owner.layer.pipe(
  Layer.provideMerge(Installation)
);
