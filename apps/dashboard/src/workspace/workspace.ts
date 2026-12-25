import * as Arr from "effect/Array";
import * as Num from "effect/Number";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Component from "effect/ui/Component";
import * as Html from "effect/ui/html/Html";
import * as Router from "effect/ui/Router";
import * as UiSchema from "effect/ui/UiSchema";

import { guardedPage } from "../components/page-state/guarded-page.ts";
import { loadAgain, loadStatus } from "../components/page-state/load.ts";
import { PageState } from "../components/page-state/page-state.ts";
import { Drafts } from "../flags/drafts/drafts.ts";
import { RunSaveConfig } from "../flags/drafts/run-save-config.ts";
import { Visits } from "../flags/visits.ts";
import { ListProjects } from "../projects/queries/list-projects.ts";
import { AppRoute, WorkspaceRoute } from "../routes.ts";
import { onSignedOut } from "../session/on-signed-out.ts";
import { GetCurrentUser } from "../session/queries/get-current-user.ts";
import { flagsOfRoute, isFirstLoad } from "./flags-of-route.ts";
import { LateJumpSearch, prefetchPages } from "./late-pages.ts";
import { Queries } from "./queries.ts";
import { Shell } from "./shell.ts";
import { WorkspacePage } from "./workspace-page.ts";

const hasOwnSearch = AppRoute.isAnyOf(["Flags", "Home"]);

const Message = UiSchema.TaggedEnum({
  Crashed: { key: Schema.String },
  LostSession: {},
  Retried: {},
});

const Retry = loadAgain(GetCurrentUser, ListProjects);

const WorkspaceNoDeps = Html.component({
  message: Message,
  model: Schema.Struct({
    attempt: Schema.Natural,
    crashedKey: Schema.String,
  }),
  name: "Workspace",
  props: Schema.Struct({ route: WorkspaceRoute }),
  queries: {
    ...flagsOfRoute,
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
}).make({
  init: () => ({ attempt: 0, crashedKey: "" }),
  subscriptions: () => [prefetchPages],
  update: {
    Crashed: (state, { key }) => state.evolve({ crashedKey: key }),
    LostSession: (state) =>
      state.run(
        Router.Load.make({
          href: AppRoute.SignIn.href({
            search: { next: AppRoute.print(state.props.route) },
          }),
        }).pipe(Command.asNoop)
      ),
    Retried: (state) =>
      state.evolve({ attempt: Num.increment }).run(Retry.make()),
  },
  view: (html, { attempt, crashedKey }) => {
    const { route } = html.props;
    const { environments, flags, projects, user } = html.queries;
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

    const project = Option.getOrUndefined(data)?.project;

    const page = data.pipe(
      Option.map((loaded) => WorkspacePage(html, { ...loaded, route })),
      Option.getOrUndefined
    );

    const status = isFirstLoad(environments, flags)
      ? "loading"
      : loadStatus(projects, user);

    const key = `${page?.key}#${attempt}`;
    const hasCrashed = key === crashedKey;

    return Shell(html, {
      props: { ...Option.getOrUndefined(data), route },
      slots: {
        page: [
          project !== undefined &&
            !hasOwnSearch(route) &&
            LateJumpSearch(html, {
              fallback: () => html.div(),
              key: `jump#${attempt}`,
              props: { project, route },
            }),
          PageState(html, {
            key: "page",
            onEmit: { Retried: () => Message.Retried() },
            props: {
              size: "page",
              status: hasCrashed ? "unknown" : status,
            },
            slots: {
              page:
                page !== undefined &&
                guardedPage(html, page, {
                  hasCrashed,
                  key,
                  onCrash: Message.Crashed({ key }),
                }),
            },
          }),
        ],
      },
    });
  },
});

/** The navigation and the page beside it, for a signed-in user. It leads to the sign-in when the session is over. */
export const Workspace = Component.provide(WorkspaceNoDeps, [
  Drafts,
  { props: ({ route }) => ({ route }), provider: Visits },
]).pipe(Component.provide([Queries, RunSaveConfig.live]));
