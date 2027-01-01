import { SaveCookie } from "@louver/i18n/save-cookie";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Component from "effect/ui/Component";
import * as Head from "effect/ui/Head";
import * as Html from "effect/ui/html/Html";
import * as HtmlHead from "effect/ui/html/HtmlHead";
import * as Router from "effect/ui/Router";
import * as UiSchema from "effect/ui/UiSchema";

import { sessionNews } from "#dashboard/api/session-news.ts";
import { shownUser } from "#dashboard/api/shown-user.ts";
import { brokenFallback } from "#dashboard/components/page-state/broken-app.ts";
import { lateComponent } from "#dashboard/components/page-state/late-component.ts";
import {
  Theme,
  ThemeSchema,
  themeHead,
} from "#dashboard/components/theme/theme.ts";
import { NotFoundPage } from "#dashboard/pages/not-found.ts";
import {
  AppRoute,
  WorkspaceRoute,
  afterSignIn,
  preferencesAddress,
} from "#dashboard/routes.ts";
import { NextPage } from "#dashboard/session/credentials/next-page.ts";
import { tabEvents } from "#dashboard/session/tab-events.ts";
import { PreferencesSchema, Texts } from "#dashboard/texts/i18n.ts";
import { loadPage } from "#dashboard/workspace/page/late-pages.ts";

import { OpenAddress } from "./open-address.ts";
import { UnseenNotice } from "./unseen-notice.ts";

const ConsentPage = lateComponent(
  "ConsentPage",
  () => import("#dashboard/pages/consent.ts")
);

const SetPasswordPage = lateComponent(
  "SetPasswordPage",
  () => import("#dashboard/pages/set-password.ts")
);

const SignInPage = lateComponent(
  "SignInPage",
  () => import("#dashboard/pages/sign-in.ts")
);

const Workspace = lateComponent("Workspace", () => import("./workspace.ts"));

const Message = UiSchema.TaggedEnum({
  AdmittedUser: {},
  ChangedRoute: { route: AppRoute },
  FinishedOpening: {},
});

const isWorkspace = Schema.is(WorkspaceRoute);

const nextAddress = (route: typeof AppRoute.Type) =>
  AppRoute.guards.SignIn(route) ? route.search.next : undefined;

const partsOutside = {
  Consent: [ConsentPage],
  NotFound: [],
  SetPassword: [SetPasswordPage],
  SignIn: [SignInPage],
};

/**
 * Loads the code of the page at `route`. Do it before the dashboard takes over the HTML from the
 * server: a part whose code comes later is put into the page again, and Safari then scrolls to the top.
 */
export const loadFirstPage = Effect.fnUntraced(function* (
  route: typeof AppRoute.Type
) {
  const parts = isWorkspace(route) ? [Workspace] : partsOutside[route._tag];

  yield* Effect.all(
    [
      ...Arr.map(parts, ({ preload }) => Effect.promise(preload)),
      loadPage(route),
    ],
    { concurrency: "unbounded", discard: true }
  );
});

const loadNextPage = Effect.map(Router.Router, ({ location }) =>
  Effect.suspend(() => {
    const { address, page } = AppRoute.resolve(location().url).pipe(
      Option.flatMap(({ route }) => Option.fromUndefinedOr(nextAddress(route))),
      Option.getOrUndefined,
      afterSignIn
    );

    return loadFirstPage(page).pipe(
      Effect.as(Option.none()),
      Effect.timeoutOrElse({
        duration: "10 seconds",
        orElse: () => Effect.succeedSome(address),
      })
    );
  })
);

const Pages = Html.component({
  message: Message,
  model: Schema.Struct({
    hasWorkspace: Schema.Boolean,
    isOpening: Schema.Boolean,
    route: AppRoute,
    signInVisit: Schema.Int,
  }),
  name: "Pages",
  props: Schema.Struct({ route: AppRoute }),
  reads: { i18n: Texts, theme: Theme },
}).make({
  head: ({ reads: { i18n, theme } }) => [
    Head.title(`${i18n.text("unavailable.loading")} · Louver`),
    Head.titleTemplate((title) => `${title} · Louver`),
    HtmlHead.lang(i18n.language),
    ...themeHead(theme),
  ],
  init: ({ props: { route } }) => ({
    route,
    hasWorkspace: isWorkspace(route),
    isOpening: false,
    signInVisit: 0,
  }),
  subscriptions: ({ model }) => [
    Router.subscription(AppRoute, model.route, (route) =>
      Message.ChangedRoute({ route })
    ),
  ],
  update: {
    AdmittedUser: (state) => {
      const { address } = afterSignIn(nextAddress(state.model.route));

      return state
        .evolve({ isOpening: true })
        .run(OpenAddress.make({ address }));
    },
    ChangedRoute: (state, { route }) => {
      const next = state.evolve({
        hasWorkspace: (hasWorkspace) => hasWorkspace || isWorkspace(route),
        route: () => route,
      });

      return state.model.isOpening && AppRoute.guards.SignIn(route)
        ? next.evolve({ isOpening: false, signInVisit: (visit) => visit + 1 })
        : next;
    },
    FinishedOpening: (state) => state.evolve({ isOpening: false }),
  },
  view: (html, { hasWorkspace, isOpening, route, signInVisit }) => {
    const fallback = brokenFallback(html);

    return html.div.children(
      hasWorkspace &&
        Workspace(html, {
          fallback,
          props: { route: isWorkspace(route) ? route : undefined },
        }),
      AppRoute.guards.Consent(route) &&
        ConsentPage(html, { fallback, props: route.search }),
      AppRoute.guards.NotFound(route) &&
        NotFoundPage(html, { fallback, props: { size: "full" } }),
      AppRoute.guards.SetPassword(route) && SetPasswordPage(html, { fallback }),
      (AppRoute.guards.SignIn(route) || isOpening) &&
        SignInPage(html, {
          fallback,
          key: `${signInVisit}`,
          onEmit: {
            AdmittedUser: () => Message.AdmittedUser(),
            FinishedOpening: () => Message.FinishedOpening(),
          },
          props: {
            notice: AppRoute.guards.SignIn(route)
              ? route.search.notice
              : undefined,
          },
        }),
      UnseenNotice(html, { props: { route } })
    );
  },
});

const VisitorSchema = Schema.Struct({
  ...PreferencesSchema.fields,
  theme: ThemeSchema,
});

const AppNoDeps = Html.component({
  message: Schema.Never,
  model: Schema.Struct({}),
  name: "App",
  props: Schema.Struct({ route: AppRoute, visitor: VisitorSchema }),
}).make({
  init: () => ({}),
  update: (state) => state.model,
  view: (html) =>
    Pages(html, {
      fallback: brokenFallback(html),
      props: { route: html.props.route },
    }),
});

/** The dashboard. The server and the browser render it with the same props. */
export const App = Component.provide(AppNoDeps, [
  { props: ({ visitor }) => visitor, provider: Texts },
  { props: ({ visitor }) => ({ theme: visitor.theme }), provider: Theme },
]).pipe(
  Component.provide([
    SaveCookie.layer(preferencesAddress),
    Layer.effect(NextPage, loadNextPage),
    OpenAddress.layer,
    sessionNews,
    shownUser,
    tabEvents,
  ])
);
