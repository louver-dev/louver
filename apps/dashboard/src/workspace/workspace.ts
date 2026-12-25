import { UserSchema } from "@louver/contracts/user/user";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import * as Command from "effect/ui/Command";
import * as Component from "effect/ui/Component";
import * as Html from "effect/ui/html/Html";
import * as Router from "effect/ui/Router";
import * as Subscription from "effect/ui/Subscription";
import * as UiSchema from "effect/ui/UiSchema";

import { SessionNews } from "../api/session-news.ts";
import { brokenFallback } from "../components/page-state/broken-app.ts";
import { loadAgain } from "../components/page-state/load.ts";
import { Drafts, DraftsMessage } from "../flags/drafts/drafts.ts";
import { RunSaveConfig } from "../flags/drafts/run-save-config.ts";
import { Visits } from "../flags/visits.ts";
import { AppRoute, WorkspaceRoute } from "../routes.ts";
import { AskUser } from "../session/ask-user.ts";
import { onSignedOut } from "../session/on-signed-out.ts";
import { GetCurrentUser } from "../session/queries/get-current-user.ts";
import { Queries } from "./queries.ts";
import { WorkspacePages } from "./workspace-pages.ts";

const Message = UiSchema.TaggedEnum({
  Arrived: { userId: UserSchema.fields.id },
  LostSession: { isAsked: Schema.Boolean },
  Refused: {},
  Returned: {},
});

const CheckUser = loadAgain(GetCurrentUser);

const hearRefused = Subscription.make(
  "HearRefused",
  Effect.map(SessionNews, ({ refused }) =>
    Stream.map(refused, () => Message.Refused())
  ).pipe(Stream.unwrap)
);

const WorkspaceNoDeps = Html.component({
  message: Message,
  model: Schema.Struct({
    isSignedIn: Schema.Boolean,
    userId: Schema.Option(UserSchema.fields.id),
  }),
  name: "Workspace",
  props: Schema.Struct({ route: Schema.optional(WorkspaceRoute) }),
  queries: {
    user: {
      args: ({ props }) => (props.route === undefined ? undefined : {}),
      onChange: (result) =>
        AsyncResult.isSuccess(result) && !result.waiting
          ? Message.Arrived({ userId: result.value.id })
          : onSignedOut(() => Message.LostSession({ isAsked: false }))(result),
      query: GetCurrentUser,
    },
  },
}).make({
  init: () => ({ isSignedIn: true, userId: Option.none() }),
  onPropsChange: (props, previous) =>
    props.route !== undefined && previous.route === undefined
      ? Message.Returned()
      : undefined,
  subscriptions: () => [hearRefused],
  update: {
    Arrived: (state, { userId }) => {
      const { route } = state.props;

      const isOther = Option.exists(
        state.model.userId,
        (known) => known !== userId
      );

      return isOther && route !== undefined
        ? state
            .evolve({ isSignedIn: false })
            .send(Drafts, DraftsMessage.Forgot())
            .run(
              Router.Load.make({ href: AppRoute.print(route) }).pipe(
                Command.asNoop
              )
            )
        : { isSignedIn: true, userId: Option.some(userId) };
    },
    LostSession: (state, { isAsked }) => {
      const { route } = state.props;

      return route === undefined || !(isAsked || state.model.isSignedIn)
        ? state.model
        : state.evolve({ isSignedIn: false }).run(
            Router.replace(
              AppRoute,
              AppRoute.SignIn({
                search: { next: AppRoute.print(route), notice: "session-over" },
              })
            ).pipe(Command.asNoop)
          );
    },
    Refused: (state) =>
      state.queries.user.waiting || state.props.route === undefined
        ? state.model
        : state.run(CheckUser.make()),
    Returned: (state) =>
      state.run(
        AskUser.make().pipe(
          Command.map((isSignedIn) =>
            isSignedIn ? Component.noop : Message.LostSession({ isAsked: true })
          )
        )
      ),
  },
  view: (html, { isSignedIn }) => {
    const { route } = html.props;

    return html.div.children(
      route !== undefined &&
        WorkspacePages(html, {
          fallback: brokenFallback(html),
          props: { isSignedIn, route },
        })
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
  Drafts,
  { props: ({ route }) => ({ route }), provider: Visits },
]).pipe(
  Component.provide([
    AskUser.layer.pipe(Layer.provideMerge(Queries)),
    RunSaveConfig.live,
  ])
);
