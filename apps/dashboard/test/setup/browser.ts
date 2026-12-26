import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as HttpRouter from "effect/http/HttpRouter";
import * as HttpServerRequest from "effect/http/HttpServerRequest";
import * as Layer from "effect/Layer";
import * as TestClock from "effect/testing/TestClock";
import * as HtmlPlay from "effect/ui/html/testing/HtmlPlay";
import * as Router from "effect/ui/Router";
import * as TestHost from "effect/ui/testing/TestHost";

import { FindAddress } from "../../src/components/copy/find-address.ts";
import { AppRoute } from "../../src/routes.ts";
import { ownClient } from "../../src/server/own-client.ts";
import { App } from "../../src/workspace/app.ts";
import { louverRoutes } from "./louver.ts";
import type { Start } from "./louver.ts";
import { moodyClient, serverMood } from "./louver/server-mood.ts";

/** The addresses that the page opened with a full page load. */
export class PageLoads extends Context.Service<
  PageLoads,
  { readonly all: () => readonly string[] }
>()("@louver/dashboard/test/setup/browser/PageLoads") {}

const client = HttpRouter.HttpRouter.pipe(
  Effect.map((router) =>
    ownClient(
      router,
      HttpServerRequest.fromWeb(new Request("http://localhost/"))
    )
  ),
  Layer.unwrap
);

/** A browser at `url`, and a server that starts as `louver` says. */
export const browserAt = (url: string, louver: Start = {}) =>
  Layer.unwrap(
    Effect.sync(() => {
      const history = Router.memoryHistory(url);

      return Layer.mergeAll(
        Router.memory({ history, routes: AppRoute }),
        Layer.succeed(PageLoads, { all: history.loaded }),
        moodyClient.pipe(
          Layer.provide(client),
          Layer.provide(
            louverRoutes(louver).pipe(Layer.provideMerge(HttpRouter.layer))
          ),
          Layer.provideMerge(serverMood)
        ),
        TestHost.layer()
      );
    })
  );

/** All code of the pages. A test that loads it first does not depend on how fast the computer is. */
export const loadCode = Effect.promise(() =>
  Promise.all([
    import("../../src/flags/components/jump-search.ts"),
    import("../../src/pages/assistants.ts"),
    import("../../src/pages/new-project.ts"),
    import("../../src/pages/profile.ts"),
    import("../../src/pages/projects/audit-log.ts"),
    import("../../src/pages/projects/flag.ts"),
    import("../../src/pages/projects/flags.ts"),
    import("../../src/pages/projects/segments.ts"),
    import("../../src/pages/users.ts"),
    import("../../src/pages/projects/settings.ts"),
    import("../../src/segments/page/segment-at.ts"),
    import("../../src/workspace/unseen-message.ts"),
    import("../../src/workspace/workspace.ts"),
  ])
);

const visitor = { language: "en", theme: "system", timeZone: "UTC" } as const;

/** Opens the dashboard at the address of the browser. */
export const openApp = loadCode.pipe(
  Effect.andThen(Router.props(AppRoute)),
  Effect.flatMap(({ route }) => HtmlPlay.make(App, { route, visitor }))
);

/** Opens the page for a sign-in without a page load, like a link. */
export const goToSignIn = Effect.flatMap(Router.Router, (router) =>
  router.push(AppRoute.SignIn())
);

/** Leaves the tab of the dashboard and returns to it, which loads old data again. */
export const comeBack = TestHost.setVisible(false).pipe(
  Effect.andThen(TestHost.setVisible(true))
);

/**
 * Checks again until it is true, for what comes over the live connection. A test only waits by
 * itself for answers to requests.
 */
export const eventually = <A, E, R>(check: Effect.Effect<A, E, R>) =>
  check.pipe(
    Effect.tapError(() => TestClock.withLive(Effect.sleep("5 millis"))),
    Effect.retry({ times: 100 })
  );

const openWith = (address: string) =>
  Effect.tap(openApp, (app) =>
    app.mounted(FindAddress, `https://louver.example${address}`)
  );

/** Opens the page of the assistants, for a browser that is at its address. */
export const openAssistants = openWith("/louver/mcp");

/** Opens the page of the users, for a browser that is at its address. */
export const openUsers = openWith("/set-password");
