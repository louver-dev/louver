import * as Equal from "effect/Equal";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Component from "effect/ui/Component";
import * as Html from "effect/ui/html/Html";
import * as Router from "effect/ui/Router";

import { brokenFallback } from "#dashboard/components/page-state/broken-app.ts";
import { Drafts, DraftsMessage } from "#dashboard/flag-config/drafts/drafts.ts";
import { SigningOut } from "#dashboard/flag-config/drafts/signing-out.ts";
import { Visits } from "#dashboard/flags/visits.ts";
import { Access } from "#dashboard/projects/access.ts";
import { AppRoute, WorkspaceRoute } from "#dashboard/routes.ts";
import { AskUser } from "#dashboard/session/ask-user.ts";
import { hearRefused } from "#dashboard/session/hear-refused.ts";
import { onSignedOut } from "#dashboard/session/on-signed-out.ts";
import { GetCurrentUser } from "#dashboard/session/queries/get-current-user.ts";
import { showUser } from "#dashboard/session/show-user.ts";
import {
  Answer,
  TabNews,
  TabSessionSchema,
  hearNews,
  newTab,
} from "#dashboard/session/tab-session.ts";

import { Commands } from "./commands.ts";
import { Queries } from "./queries.ts";
import { UnseenNotice } from "./unseen-notice.ts";
import { WorkspacePages } from "./workspace-pages.ts";

const refused = hearRefused(() => TabNews.RefusedRequest());

const WorkspaceNoDeps = Html.component({
  message: TabNews,
  model: TabSessionSchema,
  name: "Workspace",
  props: Schema.Struct({ route: Schema.optional(WorkspaceRoute) }),
  queries: {
    user: {
      args: ({ props }) => (props.route === undefined ? undefined : {}),
      onChange: (result) =>
        AsyncResult.isSuccess(result) && !result.waiting
          ? TabNews.RefreshedUser({
              answer: Answer.Somebody({ userId: result.value.id }),
            })
          : onSignedOut(() =>
              TabNews.RefreshedUser({ answer: Answer.Nobody() })
            )(result),
      query: GetCurrentUser,
    },
  },
  restore: false,
}).make({
  init: () => newTab,
  onPropsChange: (props, previous) =>
    props.route === undefined || Equal.equals(props.route, previous.route)
      ? undefined
      : TabNews.ChangedPage({ isBack: previous.route === undefined }),
  subscriptions: ({ model, props }) => [
    refused,
    props.route !== undefined &&
      Option.match(model.userId, { onNone: () => false, onSome: showUser }),
  ],
  update: (state, news) => {
    const { route } = state.props;
    const heard = hearNews(state.model, news);

    if (route === undefined || Option.isNone(heard)) {
      return state.model;
    }

    const next = state.set(heard.value);
    const address = AppRoute.print(route);

    return {
      asking: () =>
        next.run(
          AskUser.make().pipe(
            Command.map((answer) => TabNews.CompletedAskUser({ answer }))
          )
        ),
      changed: () =>
        next
          .send(Drafts, DraftsMessage.ForgotDrafts())
          .run(Router.Load.make({ href: address }).pipe(Command.asNoop)),
      over: () =>
        next.run(
          Router.replace(
            AppRoute,
            AppRoute.SignIn({
              search: { next: address, notice: "session-over" },
            })
          ).pipe(Command.asNoop)
        ),
      signedIn: () =>
        heard.value.userId.pipe(
          Option.filter(() => Option.isNone(state.model.userId)),
          Option.match({
            onNone: () => next,
            onSome: (userId) =>
              next.send(Drafts, DraftsMessage.SignedIn({ userId })),
          })
        ),
      silent: () => next,
    }[heard.value.stage]();
  },
  view: (html, { stage }) => {
    const { route } = html.props;

    return html.div.children(
      route !== undefined &&
        WorkspacePages(html, {
          fallback: brokenFallback(html),
          props: { isSignedIn: stage === "signedIn", route },
        }),
      UnseenNotice(html, {})
    );
  },
});

/**
 * The pages for a signed-in user. When the session is over, it leads to the sign-in and back.
 *
 * Keep it without a `route` while another page shows: it is empty then, and it keeps the drafts. If
 * somebody else signs in, it opens the page again and forgets everything.
 */
export const Workspace = Component.provide(WorkspaceNoDeps, [
  Access,
  Drafts,
  SigningOut,
  { props: ({ route }) => ({ route }), provider: Visits },
]).pipe(Component.provide(Commands.pipe(Layer.provideMerge(Queries))));
