import { ProjectIdSchema } from "@louver/contracts/id";
import type { ProjectId } from "@louver/contracts/id";
import { EntityKeySchema } from "@louver/contracts/key";
import type { EntityKey } from "@louver/contracts/key";
import * as Arr from "effect/Array";
import * as Num from "effect/Number";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Html from "effect/ui/html/Html";
import type * as Query from "effect/ui/Query";
import * as UiSchema from "effect/ui/UiSchema";

import { guardedPage } from "../components/page-state/guarded-page.ts";
import { loadAgain, loadStatus } from "../components/page-state/load.ts";
import { PageState } from "../components/page-state/page-state.ts";
import { AccessNews, accessOf } from "../domain/project-access.ts";
import type { ProjectAccessSchema } from "../domain/project-access.ts";
import {
  SigningOut,
  SigningOutMessage,
} from "../flag-config/drafts/signing-out.ts";
import { Access } from "../projects/access.ts";
import { LeaveProject } from "../projects/changes/leave-project.ts";
import { ListProjects } from "../projects/queries/list-projects.ts";
import { AppRoute, WorkspaceRoute } from "../routes.ts";
import { GetCurrentUser } from "../session/queries/get-current-user.ts";
import { TabEvent, hearTab } from "../session/tab-events.ts";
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

const visitOf = (since: number | undefined) =>
  since === undefined ? "" : `#${since}`;

const accessTo = (
  project: ReturnType<typeof projectOf>,
  at: {
    readonly access: typeof ProjectAccessSchema.Type;
    readonly route: typeof WorkspaceRoute.Type;
  }
) => {
  const known = accessOf(at.access, project?.id);
  const isOfProject = Option.isSome(projectKeyOf(at.route));
  const isShut = known.isClosed && isOfProject;

  return {
    isShut,
    isStopped: isShut && known.isStopped,
    searched: known.isClosed || hasOwnSearch(at.route) ? undefined : project,
    pageVisit: visitOf(isOfProject ? known.since : undefined),
    searchVisit: visitOf(known.since),
    waitsForFlags: project !== undefined && !isShut && showsFlags(at.route),
  };
};

const Message = UiSchema.TaggedEnum({
  ArrivedProjects: {},
  CrashedPage: { key: Schema.String },
  EnteredProject: { key: EntityKeySchema },
  LeftProject: { id: ProjectIdSchema },
  LoadedFlags: {},
  PressedRetry: {},
  PressedSignOut: {},
});

const onlyIf = <A, E>(
  isAllowed: boolean,
  result: AsyncResult.AsyncResult<A, E>
) => {
  if (isAllowed) {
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

const hearLeft = hearTab(
  TabEvent.isAnyOf(["HiddenProject", "LeftProject"]),
  ({ id }) => Message.LeftProject({ id })
);

const canShow = (
  projects: Query.Success<typeof ListProjects>,
  route: typeof WorkspaceRoute.Type,
  goneId: ProjectId
) =>
  Option.match(projectKeyOf(route), {
    onNone: () => true,
    onSome: (wanted) =>
      Arr.some(projects, ({ id, key }) => key === wanted && id !== goneId),
  });

/**
 * The navigation, and the page of the `route` beside it. Until `isSignedIn` is true, it shows
 * nothing of the user. After the server refused the project, it shows nothing of that until the
 * server says that the person can see it. Then the page opens again, as after every way back: it can
 * show what the tab still knows while it loads that again.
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
    projects: {
      args: () => ({}),
      onChange: (result) =>
        AsyncResult.isSuccess(result) && !result.waiting
          ? Message.ArrivedProjects()
          : undefined,
      query: ListProjects,
    },
    user: {
      args: () => ({}),
      query: GetCurrentUser,
    },
  },
  reads: { access: Access, signingOut: SigningOut },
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
  subscriptions: () => [hearLeft, loadOtherPages],
  update: {
    ArrivedProjects: (state) => {
      const { projects } = state.queries;

      return AsyncResult.isSuccess(projects)
        ? state.send(
            Access,
            AccessNews.ArrivedProjects({
              at: projects.timestamp,
              projectIds: Arr.map(projects.value, ({ id }) => id),
            })
          )
        : state.model;
    },
    CrashedPage: (state, { key }) => state.evolve({ crashedKey: key }),
    EnteredProject: (state, { key }) =>
      state.evolve({ lastProjectKey: Option.some(key) }),
    LeftProject: (state, { id }) => {
      const known = AsyncResult.value(state.queries.projects);
      const projects = Option.getOrElse(known, () => []);

      return canShow(projects, state.props.route, id)
        ? state.model
        : state.run(LeaveProject.make().pipe(Command.asNoop));
    },
    LoadedFlags: (state) => state.evolve({ hasLoadedFlags: true }),
    PressedRetry: (state) =>
      state
        .evolve({ attempt: Num.increment })
        .send(Access, AccessNews.PressedRetry())
        .run(RetryWorkspace.make()),
    PressedSignOut: (state) =>
      state.send(
        SigningOut,
        SigningOutMessage.PressedSignOut({ place: "page" })
      ),
  },
  view: (html, { attempt, crashedKey, hasLoadedFlags, lastProjectKey }) => {
    const { isSignedIn, route } = html.props;
    const { projects } = html.queries;

    const user = onlyIf(isSignedIn, html.queries.user);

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

    const {
      isShut,
      isStopped,
      pageVisit,
      searched,
      searchVisit,
      waitsForFlags,
    } = accessTo(project, {
      access: html.reads.access,
      route,
    });

    const page = data.pipe(
      Option.filter(() => !isShut),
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

    const loading =
      !hasLoadedFlags && waitsForFlags
        ? "loading"
        : loadStatus(onlyIf(!isShut, projects), user);

    const key = `${page?.key}#${attempt}${pageVisit}`;
    const hasCrashed = key === crashedKey;

    return Shell(html, {
      props: { ...Option.getOrUndefined(data), route },
      slots: {
        page: [
          searched !== undefined &&
            Late.JumpSearch(html, {
              fallback: () => html.div(),
              key: `jump#${searched.id}#${attempt}${searchVisit}`,
              props: { route, project: searched },
            }),
          PageState(html, {
            key: "page",
            onEmit: { Retried: () => Message.PressedRetry() },
            props: {
              size: "page",
              status: hasCrashed || isStopped ? "unknown" : loading,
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
