import { ProjectIdSchema } from "@louver/contracts/id";
import { EntityKeySchema } from "@louver/contracts/key";
import * as Arr from "effect/Array";
import * as Num from "effect/Number";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";

import { guardedPage } from "#dashboard/components/page-state/guarded-page.ts";
import {
  loadAgain,
  loadStatus,
} from "#dashboard/components/page-state/load.ts";
import { PageState } from "#dashboard/components/page-state/page-state.ts";
import { AccessNews } from "#dashboard/domain/project-access.ts";
import {
  SigningOut,
  SigningOutMessage,
} from "#dashboard/flag-config/drafts/signing-out.ts";
import { Access } from "#dashboard/projects/access.ts";
import { LeaveProject } from "#dashboard/projects/changes/leave-project.ts";
import { ListProjects } from "#dashboard/projects/queries/project/list-projects.ts";
import { WorkspaceRoute } from "#dashboard/routes.ts";
import { GetCurrentUser } from "#dashboard/session/queries/get-current-user.ts";
import { TabEvent, hearTab } from "#dashboard/session/tab-events.ts";
import {
  ItemOnHover,
  Late,
  loadOtherPages,
} from "#dashboard/workspace/page/late-pages.ts";
import {
  accessTo,
  canShow,
  projectKeyOf,
  projectOf,
} from "#dashboard/workspace/page/project-in-view.ts";
import { WorkspacePage } from "#dashboard/workspace/page/workspace-page.ts";

import { Shell } from "./shell.ts";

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

const isAnswered = <A, E>(result: AsyncResult.AsyncResult<A, E>) =>
  AsyncResult.isSuccess(result) && !result.waiting;

const waitsForAnswer = <A, E>(
  result: AsyncResult.AsyncResult<A, E>,
  asked: { readonly isBack: boolean; readonly isSeeking: boolean }
) => asked.isSeeking && !(asked.isBack && isAnswered(result));

const RetryWorkspace = loadAgain(
  "workspace/RetryWorkspace",
  GetCurrentUser,
  ListProjects
);

const SeekProject = loadAgain("workspace/SeekProject", ListProjects);

const hearLeft = hearTab(
  TabEvent.isAnyOf(["HiddenProject", "LeftProject"]),
  ({ id }) => Message.LeftProject({ id })
);

/**
 * The navigation, and the page of the `route` beside it. Until `isSignedIn` is true, it shows
 * nothing of the user. After the server refused the project, it shows nothing of that until the
 * server says that the person can see it. Then the page opens again, as after every way back: it can
 * show what the tab still knows while it loads that again. If the tab does not know the project of a new
 * address, it loads the projects once more before it says that there is none.
 */
export const WorkspacePages = Html.component({
  message: Message,
  model: Schema.Struct({
    attempt: Schema.Natural,
    crashedKey: Schema.String,
    hasLoadedFlags: Schema.Boolean,
    isBack: Schema.Boolean,
    isSeeking: Schema.Boolean,
    lastProjectKey: Schema.Option(EntityKeySchema),
  }),
  name: "WorkspacePages",
  props: Schema.Struct({ isSignedIn: Schema.Boolean, route: WorkspaceRoute }),
  queries: {
    projects: {
      args: () => ({}),
      onChange: (result) =>
        isAnswered(result) ? Message.ArrivedProjects() : undefined,
      query: ListProjects,
    },
    user: {
      args: () => ({}),
      query: GetCurrentUser,
    },
  },
  reads: { access: Access, signingOut: SigningOut },
  restore: (model) => ({ ...model, isBack: true }),
}).make({
  init: ({ props }) => ({
    attempt: 0,
    crashedKey: "",
    hasLoadedFlags: false,
    isBack: false,
    isSeeking: false,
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
        ? state.evolve({ isSeeking: false }).send(
            Access,
            AccessNews.ArrivedProjects({
              at: projects.timestamp,
              projectIds: Arr.map(projects.value, ({ id }) => id),
            })
          )
        : state.model;
    },
    CrashedPage: (state, { key }) => state.evolve({ crashedKey: key }),
    EnteredProject: (state, { key }) => {
      const isSeeking = state.queries.projects.pipe(
        AsyncResult.value,
        Option.exists(
          (known) => !Arr.some(known, (project) => project.key === key)
        )
      );

      const entered = state.evolve({
        isSeeking,
        isBack: false,
        lastProjectKey: Option.some(key),
      });

      return isSeeking ? entered.run(SeekProject.make()) : entered;
    },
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
      state.send(SigningOut, SigningOutMessage.PressedSignOut()),
  },
  view: (html, model) => {
    const { attempt, crashedKey, hasLoadedFlags, lastProjectKey } = model;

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
      linked,
      pageVisit,
      searched,
      searchVisit,
      waitsForFlags,
    } = accessTo(project, {
      access: html.reads.access,
      isSeeking: waitsForAnswer(projects, model),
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
          ItemOnHover(html, { user, project: linked }),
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
