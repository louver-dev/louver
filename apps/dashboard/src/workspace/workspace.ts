import * as Arr from "effect/Array";
import * as Num from "effect/Number";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Component from "effect/ui/Component";
import * as Html from "effect/ui/html/Html";
import type * as Query from "effect/ui/Query";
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
import { LateJumpSearch, loadOtherPages } from "./late-pages.ts";
import { Queries } from "./queries.ts";
import { Shell } from "./shell.ts";
import { WorkspacePage } from "./workspace-page.ts";

const hasOwnSearch = AppRoute.isAnyOf(["Flags", "Home"]);

const projectOf = (
  { params }: typeof WorkspaceRoute.Type,
  projects: Query.Success<typeof ListProjects>
) =>
  Arr.findFirst(
    projects,
    ({ key }) => !("projectKey" in params) || key === params.projectKey
  ).pipe(Option.getOrUndefined);

const showsFlags = AppRoute.isAnyOf(["Flag", "Flags"]);

const needsFlags = (
  route: typeof WorkspaceRoute.Type,
  project: ReturnType<typeof projectOf>
) => project !== undefined && showsFlags(route);

const Message = UiSchema.TaggedEnum({
  Crashed: { key: Schema.String },
  LoadedFlags: {},
  LostSession: {},
  Retried: {},
});

const Retry = loadAgain(GetCurrentUser, ListProjects);

const WorkspaceNoDeps = Html.component({
  message: Message,
  model: Schema.Struct({
    attempt: Schema.Natural,
    crashedKey: Schema.String,
    hasLoadedFlags: Schema.Boolean,
  }),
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
}).make({
  init: () => ({ attempt: 0, crashedKey: "", hasLoadedFlags: false }),
  subscriptions: () => [loadOtherPages],
  update: {
    Crashed: (state, { key }) => state.evolve({ crashedKey: key }),
    LoadedFlags: (state) => state.evolve({ hasLoadedFlags: true }),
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
  view: (html, { attempt, crashedKey, hasLoadedFlags }) => {
    const { route } = html.props;
    const { projects, user } = html.queries;

    const data = Option.all({
      projects: AsyncResult.value(projects),
      user: AsyncResult.value(user),
    }).pipe(
      Option.map((loaded) => ({
        project: projectOf(route, loaded.projects),
        user: loaded.user,
      }))
    );

    const project = Option.getOrUndefined(data)?.project;

    const page = data.pipe(
      Option.map((loaded) =>
        WorkspacePage(html, {
          ...loaded,
          route,
          onLoaded: Message.LoadedFlags(),
        })
      ),
      Option.getOrUndefined
    );

    const status =
      !hasLoadedFlags && needsFlags(route, project)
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
