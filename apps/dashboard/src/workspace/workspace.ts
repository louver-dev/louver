import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Component from "effect/ui/Component";
import * as Html from "effect/ui/html/Html";
import * as Query from "effect/ui/Query";
import * as Router from "effect/ui/Router";
import * as UiSchema from "effect/ui/UiSchema";

import { LiveClient } from "../api/services/live-client.ts";
import { LouverClient } from "../api/services/louver-client.ts";
import { Unavailable } from "../components/unavailable.ts";
import { WatchFlags } from "../flags/queries/watch-flags.ts";
import { Texts } from "../i18n.ts";
import { ListProjects } from "../projects/queries/list-projects.ts";
import { AppRoute, WorkspaceRoute } from "../routes.ts";
import { onSignedOut } from "../session/on-signed-out.ts";
import { GetCurrentUser } from "../session/queries/get-current-user.ts";
import { Shell } from "./shell.ts";
import { WorkspacePage } from "./workspace-page.ts";

const Message = UiSchema.TaggedEnum({ LostSession: {}, PressedRetry: {} });

const Retry = Command.make("Retry", {}, () =>
  Query.invalidate(GetCurrentUser, ListProjects).pipe(Effect.as(Component.noop))
);

const WorkspaceNoDeps = Html.component({
  message: Message,
  model: Schema.Struct({}),
  name: "Workspace",
  props: Schema.Struct({ route: WorkspaceRoute }),
  queries: {
    projects: {
      args: () => ({}),
      onChange: onSignedOut(() => Message.LostSession()),
      query: ListProjects,
    },
    user: {
      args: () => ({}),
      onChange: onSignedOut(() => Message.LostSession()),
      query: GetCurrentUser,
    },
  },
  reads: { i18n: Texts },
}).make({
  init: () => ({}),
  update: {
    LostSession: (state) =>
      state.run(
        Router.Load.make({
          href: AppRoute.SignIn.href({
            search: { next: AppRoute.print(state.props.route) },
          }),
        }).pipe(Command.asNoop)
      ),
    PressedRetry: (state) => state.run(Retry.make()),
  },
  view: (html) => {
    const { route } = html.props;
    const { projects, user } = html.queries;
    const { params } = route;

    const data = Option.all({
      projects: AsyncResult.value(projects),
      user: AsyncResult.value(user),
    }).pipe(
      Option.map((loaded) => ({
        project: Arr.findFirst(
          loaded.projects,
          ({ key }) => !("projectKey" in params) || key === params.projectKey
        ).pipe(Option.getOrUndefined),
        user: loaded.user,
      }))
    );

    const isFailure =
      AsyncResult.isFailure(projects) || AsyncResult.isFailure(user);

    const page = html.div.children(
      Option.match(data, {
        onNone: () =>
          isFailure &&
          html.div.class("mx-auto max-w-120 px-6 py-[18vh]").children(
            Unavailable(html, {
              i18n: html.reads.i18n,
              onRetry: Message.PressedRetry(),
            })
          ),
        onSome: (loaded) => WorkspacePage(html, { ...loaded, route }),
      })
    );

    return Shell(html, {
      props: { ...Option.getOrUndefined(data), route },
      slots: { page },
    });
  },
});

/** The navigation and the page beside it, for a signed-in user. It leads to the sign-in when the session is over. */
export const Workspace = WorkspaceNoDeps.pipe(
  Component.provide(
    Layer.mergeAll(
      GetCurrentUser.layer,
      ListProjects.layer,
      WatchFlags.layer
    ).pipe(Layer.provide([LiveClient.layer, LouverClient.layer]))
  )
);
