import * as Arr from "effect/Array";
import * as Num from "effect/Number";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import * as Html from "effect/ui/html/Html";
import type * as Query from "effect/ui/Query";
import * as UiSchema from "effect/ui/UiSchema";

import { guardedPage } from "../components/page-state/guarded-page.ts";
import { loadAgain, loadStatus } from "../components/page-state/load.ts";
import { PageState } from "../components/page-state/page-state.ts";
import { SigningOut, SigningOutMessage } from "../flags/drafts/signing-out.ts";
import { ListProjects } from "../projects/queries/list-projects.ts";
import { AppRoute, WorkspaceRoute } from "../routes.ts";
import { GetCurrentUser } from "../session/queries/get-current-user.ts";
import { LateJumpSearch, loadOtherPages } from "./late-pages.ts";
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
  PressedSignOut: {},
  Retried: {},
});

const signedIn = <A, E>(
  result: AsyncResult.AsyncResult<A, E>,
  isSignedIn: boolean
) => {
  if (isSignedIn) {
    return result;
  }

  return AsyncResult.isFailure(result)
    ? AsyncResult.failure<A, E>(result.cause, { waiting: result.waiting })
    : AsyncResult.initial<A, E>(true);
};

const Retry = loadAgain(GetCurrentUser, ListProjects);

/**
 * The navigation, and the page of the `route` beside it. Until `isSignedIn` is true, it shows
 * nothing of the user.
 */
export const WorkspacePages = Html.component({
  message: Message,
  model: Schema.Struct({
    attempt: Schema.Natural,
    crashedKey: Schema.String,
    hasLoadedFlags: Schema.Boolean,
  }),
  name: "WorkspacePages",
  props: Schema.Struct({ isSignedIn: Schema.Boolean, route: WorkspaceRoute }),
  queries: {
    projects: { args: () => ({}), query: ListProjects },
    user: {
      args: () => ({}),
      query: GetCurrentUser,
    },
  },
  reads: { signingOut: SigningOut },
}).make({
  init: () => ({ attempt: 0, crashedKey: "", hasLoadedFlags: false }),
  subscriptions: () => [loadOtherPages],
  update: {
    Crashed: (state, { key }) => state.evolve({ crashedKey: key }),
    LoadedFlags: (state) => state.evolve({ hasLoadedFlags: true }),
    PressedSignOut: (state) =>
      state.send(SigningOut, SigningOutMessage.Pressed({ place: "page" })),
    Retried: (state) =>
      state.evolve({ attempt: Num.increment }).run(Retry.make()),
  },
  view: (html, { attempt, crashedKey, hasLoadedFlags }) => {
    const { isSignedIn, route } = html.props;
    const { projects } = html.queries;

    const user = signedIn(html.queries.user, isSignedIn);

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
          onSignOut: Message.PressedSignOut(),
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
