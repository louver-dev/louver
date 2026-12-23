import { NodeHttpServer } from "@effect/platform-node";
import { databaseAudit } from "@louver/server/audit";
import { holdTransactionsOpen } from "@louver/server/test-trace";
import { Layer } from "effect";
import { HttpRouter } from "effect/http";

import { Owner, Routes, installationWith } from "./installation.ts";

const OnServer = installationWith(
  HttpRouter.serve(Routes, {
    disableListenLog: true,
    disableLogger: true,
  }).pipe(Layer.provideMerge(NodeHttpServer.layerTest))
);

export const Installation = OnServer.pipe(Layer.provide(databaseAudit));

export const InstallationWithOwner = Owner.layer.pipe(
  Layer.provideMerge(Installation)
);

/** Each transaction stays open for 50 ms, so that concurrent changes overlap. */
export const SlowInstallation = Owner.layer.pipe(
  Layer.provideMerge(OnServer),
  Layer.provide(holdTransactionsOpen)
);
