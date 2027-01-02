import { UserHandlers } from "@louver/auth/rpc";
import { AppRpcs } from "@louver/rpc/app";
import { LiveRpcs } from "@louver/rpc/live";
import {
  ContextKeyHandlers,
  LiveHandlers,
  ManagementHandlers,
} from "@louver/server/rpc";
import * as Layer from "effect/Layer";

import { RequireAppOrigin } from "#worker/http/app-origin.ts";

import { AuthenticatedInLog } from "./log-user.ts";
import { serve, serveStreams } from "./serve.ts";

/** Serves `AppRpcs` at `/louver/rpc`, and `LiveRpcs` at `/louver/live`. */
export const RpcRoutes = Layer.merge(
  serve(AppRpcs, "/louver/rpc"),
  serveStreams(LiveRpcs, "/louver/live")
).pipe(
  Layer.provide([
    AuthenticatedInLog,
    ContextKeyHandlers,
    LiveHandlers,
    ManagementHandlers,
    RequireAppOrigin,
    UserHandlers,
  ])
);
