import { SaveCookie } from "@louver/i18n/save-cookie";
import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Component from "effect/ui/Component";
import * as Head from "effect/ui/Head";
import * as Html from "effect/ui/html/Html";
import * as HtmlHead from "effect/ui/html/HtmlHead";
import * as Router from "effect/ui/Router";
import * as UiSchema from "effect/ui/UiSchema";

import { brokenFallback } from "./components/page-state/broken-app.ts";
import { Theme, ThemeSchema, themeHead } from "./components/theme.ts";
import { PreferencesSchema, Texts } from "./i18n.ts";
import { ConsentPage } from "./pages/consent.ts";
import { NotFoundPage } from "./pages/not-found.ts";
import { SetPasswordPage } from "./pages/set-password.ts";
import { SignInPage } from "./pages/sign-in.ts";
import {
  AppRoute,
  WorkspaceRoute,
  pageAfterSignIn,
  preferencesAddress,
} from "./routes.ts";
import { Workspace } from "./workspace/workspace.ts";

const Message = UiSchema.TaggedEnum({
  Admitted: {},
  ChangedRoute: { route: AppRoute },
  Opened: {},
});

const isWorkspace = Schema.is(WorkspaceRoute);

const Pages = Html.component({
  message: Message,
  model: Schema.Struct({ isOpening: Schema.Boolean, route: AppRoute }),
  name: "Pages",
  props: Schema.Struct({ route: AppRoute }),
  reads: { i18n: Texts, theme: Theme },
}).make({
  head: ({ reads: { i18n, theme } }) => [
    Head.titleTemplate((title) => `${title} · Louver`),
    HtmlHead.lang(i18n.language),
    ...themeHead(theme),
  ],
  init: ({ props }) => ({ isOpening: false, route: props.route }),
  subscriptions: ({ model }) => [
    Router.subscription(AppRoute, model.route, (route) =>
      Message.ChangedRoute({ route })
    ),
  ],
  update: {
    Admitted: (state) => {
      const { route } = state.model;

      const next = AppRoute.guards.SignIn(route)
        ? route.search.next
        : undefined;

      const page = pageAfterSignIn(next);

      return next !== undefined && AppRoute.guards.Consent(page)
        ? state.run(Router.Load.make({ href: next }).pipe(Command.asNoop))
        : state
            .evolve({ isOpening: true })
            .run(Router.replace(AppRoute, page).pipe(Command.asNoop));
    },
    ChangedRoute: (state, { route }) => state.evolve({ route: () => route }),
    Opened: (state) => state.evolve({ isOpening: false }),
  },
  view: (html, { isOpening, route }) => {
    const fallback = brokenFallback(html);

    return html.div.children(
      isWorkspace(route) && Workspace(html, { fallback, props: { route } }),
      AppRoute.guards.Consent(route) &&
        ConsentPage(html, { fallback, props: route.search }),
      AppRoute.guards.NotFound(route) &&
        NotFoundPage(html, { fallback, props: { size: "full" } }),
      AppRoute.guards.SetPassword(route) && SetPasswordPage(html, { fallback }),
      (AppRoute.guards.SignIn(route) || isOpening) &&
        SignInPage(html, {
          fallback,
          onEmit: {
            Admitted: () => Message.Admitted(),
            Opened: () => Message.Opened(),
          },
          props: {
            isPasswordSaved:
              AppRoute.guards.SignIn(route) &&
              route.search.notice === "password-saved",
          },
        })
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
]).pipe(Component.provide(SaveCookie.layer(preferencesAddress)));
