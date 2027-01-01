import type { ProjectSchema } from "@louver/contracts/project/project";
import * as Arr from "effect/Array";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as HttpRouter from "effect/http/HttpRouter";
import * as HttpServerRequest from "effect/http/HttpServerRequest";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as HtmlPlay from "effect/ui/html/testing/HtmlPlay";
import * as Router from "effect/ui/Router";
import * as Locator from "effect/ui/testing/Locator";
import * as TestHost from "effect/ui/testing/TestHost";

import { serverErrorNews } from "#dashboard/api/server-error-news.ts";
import { FindAddress } from "#dashboard/components/copy/find-address.ts";
import { loadLateCode } from "#dashboard/components/page-state/late-component.ts";
import { AppRoute } from "#dashboard/routes.ts";
import { ownClient } from "#dashboard/server/own-client.ts";
import { App } from "#dashboard/workspace/app.ts";
import { moodyClient, serverMood } from "#test/setup/louver/server-mood.ts";

import { louverRoutes } from "./louver.ts";
import type { Start } from "./louver.ts";

/** Makes the code of all pages ready. The files load with the test file, before the time of a test starts. */
export const loadCode = Effect.as(
  loadLateCode,
  import.meta.glob(
    [
      "../../src/{flags,pages,segments,workspace}/**/*.ts",
      "!../../src/workspace/client.ts",
    ],
    { eager: true }
  )
);

/** What the browser remembers: `all` addresses that the page opened with a full page load, and the `current` entry of its history. */
export class PageLoads extends Context.Service<
  PageLoads,
  {
    readonly all: () => readonly string[];
    readonly current: ReturnType<typeof Router.memoryHistory>["current"];
  }
>()("@louver/dashboard/test/setup/browser/PageLoads") {}

/** What the browser history keeps of the page that the person is at, as JSON. */
export const savedPage = PageLoads.pipe(
  Effect.map(({ current }) => current().state),
  Effect.flatMap(Schema.encodeEffect(Schema.fromJsonString(Schema.Unknown)))
);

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
  loadCode.pipe(
    Effect.map(() => {
      const history = Router.memoryHistory(url);

      return Layer.mergeAll(
        Router.memory({ history, routes: AppRoute }),
        serverErrorNews(),
        Layer.succeed(PageLoads, {
          all: history.loaded,
          current: history.current,
        }),
        moodyClient.pipe(
          Layer.provide(client),
          Layer.provide(
            louverRoutes(louver).pipe(Layer.provideMerge(HttpRouter.layer))
          ),
          Layer.provideMerge(serverMood)
        )
      ).pipe(Layer.provideMerge(TestHost.layer()));
    }),
    Layer.unwrap
  );

/** What the dashboard starts with at the address of the browser. */
export const appProps = AppRoute.pipe(
  Router.props,
  Effect.map(({ route }) => ({
    route,
    visitor: { language: "en", theme: "system", timeZone: "UTC" } as const,
  }))
);

/** Opens the dashboard at the address of the browser. */
export const openApp = appProps.pipe(
  Effect.flatMap((props) => HtmlPlay.make(App, props))
);

/** Opens the dashboard at another address of the same browser, in a tab with a history of its own. */
export const openTab = (url: string) =>
  openApp.pipe(
    Effect.provide(
      Router.memory({ history: Router.memoryHistory(url), routes: AppRoute })
    )
  );

const { label, role } = HtmlLocator;

/** Saves the draft on the page of a flag or a segment in production. */
export const saveDraft = Effect.fnUntraced(function* (
  app: Effect.Success<typeof openApp>
) {
  yield* app.click(role("button", { name: "Review change" }));

  yield* app.click(role("button", { name: "Save in Production" }));
});

/** Adds keys on the page of a segment, with a comma between two of them. */
export const addKeys = Effect.fnUntraced(function* (
  app: Effect.Success<typeof openApp>,
  keys: string
) {
  yield* app.click(role("button", { name: "Add keys" }));

  yield* app.type(label("Keys"), keys);

  yield* app.submit(label("Keys"));
});

/** Opens the dashboard for a person who reads this language. */
export const openAppIn = (language: "de" | "en") =>
  Effect.flatMap(appProps, ({ route, visitor }) =>
    HtmlPlay.make(App, { route, visitor: { ...visitor, language } })
  );

/** Opens the page for a sign-in without a page load, like a link. */
export const goToSignIn = Effect.flatMap(Router.Router, (router) =>
  router.push(AppRoute.SignIn())
);

/** Opens the audit log of a project without a page load, like a link. */
export const goToAuditLog = ({ key }: typeof ProjectSchema.Type) =>
  Effect.flatMap(Router.Router, (router) =>
    router.push(AppRoute.AuditLog({ params: { projectKey: key } }))
  );

/** Leaves the tab of the dashboard and returns to it, which loads old data again. */
export const comeBack = TestHost.setVisible(false).pipe(
  Effect.andThen(TestHost.setVisible(true))
);

const openWith = (path: string) =>
  Effect.tap(openApp, (app) =>
    app.mounted(FindAddress({ path }), `https://louver.example${path}`)
  );

/** Opens the page of the assistants, for a browser that is at its address. */
export const openAssistants = openWith("/louver/mcp");

/** Opens the page of the users, for a browser that is at its address. */
export const openUsers = openWith("/set-password");

/** The errors that a page says. A form draws the place for its error at all times, and here it counts only with a text. */
export const alert = Locator.make("an alert with a text", (root) =>
  Arr.filter(
    HtmlLocator.role("alert").all(root),
    (node) => Locator.textOf(node) !== ""
  )
);
