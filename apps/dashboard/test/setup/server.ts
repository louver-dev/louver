import * as Effect from "effect/Effect";
import * as Fn from "effect/Function";
import * as HttpRouter from "effect/http/HttpRouter";
import * as Layer from "effect/Layer";

import { dashboardRoutes } from "../../src/server/dashboard-routes.ts";

/** Starts the server of the dashboard with the routes of Louver, and returns a function that calls it. */
export const startServer = Fn.flow(
  (louver: Layer.Layer<never, never, HttpRouter.HttpRouter>) =>
    Effect.acquireRelease(
      Effect.sync(() =>
        HttpRouter.toWebHandler(
          Layer.merge(dashboardRoutes({ basePath: "" }), louver),
          { disableLogger: true }
        )
      ),
      ({ dispose }) => Effect.promise(dispose)
    ),
  Effect.map(
    ({ handler }) =>
      (path: string, headers: Record<string, string> = {}, body?: string) =>
        Effect.promise(() =>
          handler(
            new Request(`http://localhost${path}`, {
              headers,
              ...(body !== undefined && { body, method: "POST" }),
            })
          )
        )
  )
);
