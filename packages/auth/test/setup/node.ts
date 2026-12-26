import * as NodeHttpServer from "@effect/platform-node/NodeHttpServer";
import { databaseAudit } from "@louver/server/audit";
import { holdTransactionsOpen } from "@louver/server/test-trace";
import * as HttpRouter from "effect/http/HttpRouter";
import * as Layer from "effect/Layer";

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

/** A new installation without a user, in which each transaction stays open for 50 ms, so that concurrent changes overlap. */
export const SlowSetup = OnServer.pipe(Layer.provide(holdTransactionsOpen));

export const SlowInstallation = Owner.layer.pipe(Layer.provideMerge(SlowSetup));
