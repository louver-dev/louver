import * as NodeHttpServer from "@effect/platform-node/NodeHttpServer";
import { auditWithNames } from "@louver/auth/audit";
import { holdTransactionsOpen } from "@louver/server/test-trace";
import * as HttpRouter from "effect/http/HttpRouter";
import * as Layer from "effect/Layer";

import { Owner, Routes, installationWith } from "./installation.ts";

/** Serves `Routes`, and gives the HTTP client that calls them. */
export const Server = HttpRouter.serve(Routes, {
  disableListenLog: true,
  disableLogger: true,
}).pipe(Layer.provideMerge(NodeHttpServer.layerTest));

const OnServer = installationWith(Server);

export const Installation = OnServer.pipe(Layer.provide(auditWithNames));

export const InstallationWithOwner = Owner.layer.pipe(
  Layer.provideMerge(Installation)
);

/** A new installation without a user, in which each transaction stays open for 50 ms, so that concurrent changes overlap. */
export const SlowSetup = OnServer.pipe(Layer.provide(holdTransactionsOpen));

export const SlowInstallation = Owner.layer.pipe(Layer.provideMerge(SlowSetup));
