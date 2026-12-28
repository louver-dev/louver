import * as Effect from "effect/Effect";
import * as Fn from "effect/Function";
import * as HttpRouter from "effect/http/HttpRouter";
import * as Layer from "effect/Layer";

import { loadLateCode } from "../../src/components/page-state/late-component.ts";
import { dashboardRoutes } from "../../src/server/dashboard-routes.ts";

/** Starts the server of the dashboard with the routes of Louver, and returns a function that calls it. All code is there before the first call, and the server has the clock of the test, so that a slow computer does not make a page late. */
export const startServer = Fn.flow(
  (louver: Layer.Layer<never, never, HttpRouter.HttpRouter>) =>
    Effect.acquireRelease(
      loadLateCode.pipe(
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
