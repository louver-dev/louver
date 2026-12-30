import * as Effect from "effect/Effect";
import * as Fn from "effect/Function";
import * as HttpRouter from "effect/http/HttpRouter";
import * as Layer from "effect/Layer";

import { dashboardRoutes } from "#dashboard/server/dashboard-routes.ts";

import { loadCode } from "./browser.ts";

/** Starts the server of the dashboard with the routes of Louver, and returns a function that calls it. All code is there before the first call, and the server has the clock of the test, so that a slow computer does not make a page late. */
export const startServer = Fn.flow(
  (louver: Layer.Layer<never, never, HttpRouter.HttpRouter>) =>
    Effect.acquireRelease(
      loadCode.pipe(
        Effect.map(() =>
          HttpRouter.toWebHandler(
            Layer.merge(dashboardRoutes({ basePath: "" }), louver),
            { disableLogger: true }
          )
        )
      ),
      ({ dispose }) => Effect.promise(dispose)
    ),
  Effect.zipWith(
    Effect.context(),
    ({ handler }, context) =>
      (path: string, headers: Record<string, string> = {}, body?: string) =>
        Effect.promise(() =>
          handler(
            new Request(`http://localhost${path}`, {
              headers,
              ...(body !== undefined && { body, method: "POST" }),
            }),
            context
          )
        )
  )
);
