import { EntityKeySchema } from "@louver/contracts/key";
import type { EntityKey } from "@louver/contracts/key";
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
import {
  SigningOut,
  SigningOutMessage,
} from "../flag-config/drafts/signing-out.ts";
import { ListProjects } from "../projects/queries/list-projects.ts";
import { AppRoute, WorkspaceRoute } from "../routes.ts";
import { GetCurrentUser } from "../session/queries/get-current-user.ts";
import { Late, loadOtherPages } from "./late-pages.ts";
import { Shell } from "./shell.ts";
import { WorkspacePage } from "./workspace-page.ts";

const hasOwnSearch = AppRoute.isAnyOf(["Flags", "Home"]);

const projectKeyOf = ({ params }: typeof WorkspaceRoute.Type) =>
  "projectKey" in params ? Option.some(params.projectKey) : Option.none();

const projectOf = (
  projects: Query.Success<typeof ListProjects>,
  at: {
    readonly lastKey: Option.Option<EntityKey>;
    readonly route: typeof WorkspaceRoute.Type;
  }
) => {
  const withKey = Option.flatMap((wanted: EntityKey) =>
    Arr.findFirst(projects, ({ key }) => key === wanted)
  );

  const ownKey = projectKeyOf(at.route);

  return Option.isSome(ownKey)
    ? withKey(ownKey).pipe(Option.getOrUndefined)
    : withKey(at.lastKey).pipe(
        Option.orElse(() => Arr.head(projects)),
        Option.getOrUndefined
      );
};

const showsFlags = AppRoute.isAnyOf(["Flag", "Flags"]);

const needsFlags = (
  route: typeof WorkspaceRoute.Type,
  project: ReturnType<typeof projectOf>
) => project !== undefined && showsFlags(route);

const Message = UiSchema.TaggedEnum({
  CrashedPage: { key: Schema.String },
  EnteredProject: { key: EntityKeySchema },
  LoadedFlags: {},
  PressedRetry: {},
  PressedSignOut: {},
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

const RetryWorkspace = loadAgain(
  "workspace/RetryWorkspace",
  GetCurrentUser,
  ListProjects
);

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
    lastProjectKey: Schema.Option(EntityKeySchema),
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
  init: ({ props }) => ({
    attempt: 0,
    crashedKey: "",
    hasLoadedFlags: false,
    lastProjectKey: projectKeyOf(props.route),
  }),
  onPropsChange: (props, previous) => {
    const next = projectKeyOf(props.route);

    return Option.isSome(next) &&
      next.value !== Option.getOrUndefined(projectKeyOf(previous.route))
      ? Message.EnteredProject({ key: next.value })
      : undefined;
  },
  subscriptions: () => [loadOtherPages],
  update: {
    CrashedPage: (state, { key }) => state.evolve({ crashedKey: key }),
    EnteredProject: (state, { key }) =>
      state.evolve({ lastProjectKey: Option.some(key) }),
    LoadedFlags: (state) => state.evolve({ hasLoadedFlags: true }),
    PressedRetry: (state) =>
      state.evolve({ attempt: Num.increment }).run(RetryWorkspace.make()),
    PressedSignOut: (state) =>
      state.send(
        SigningOut,
        SigningOutMessage.PressedSignOut({ place: "page" })
      ),
  },
  view: (html, { attempt, crashedKey, hasLoadedFlags, lastProjectKey }) => {
    const { isSignedIn, route } = html.props;
    const { projects } = html.queries;

    const user = signedIn(html.queries.user, isSignedIn);

    const data = Option.all({
      projects: AsyncResult.value(projects),
      user: AsyncResult.value(user),
    }).pipe(
      Option.map((loaded) => ({
        ...loaded,
        project: projectOf(loaded.projects, { lastKey: lastProjectKey, route }),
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
            Late.JumpSearch(html, {
              fallback: () => html.div(),
              key: `jump#${attempt}`,
              props: { project, route },
            }),
          PageState(html, {
            key: "page",
            onEmit: { Retried: () => Message.PressedRetry() },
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
                  onCrash: Message.CrashedPage({ key }),
                }),
            },
          }),
        ],
      },
    });
  },
});
