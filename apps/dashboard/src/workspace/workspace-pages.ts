import { ProjectIdSchema } from "@louver/contracts/id";
import { EntityKeySchema } from "@louver/contracts/key";
import * as Num from "effect/Number";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Html from "effect/ui/html/Html";
import * as Router from "effect/ui/Router";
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
import { staleProjects } from "#dashboard/projects/queries/projects/stale-projects.ts";
import { AppRoute, WorkspaceRoute } from "#dashboard/routes.ts";
import { GetCurrentUser } from "#dashboard/session/queries/get-current-user.ts";
import { TabEvent, hearTab } from "#dashboard/session/tab-events.ts";
import {
  ItemOnHover,
  Late,
  loadOtherPages,
} from "#dashboard/workspace/page/late-pages.ts";
import { openProject } from "#dashboard/workspace/page/open-project.ts";
import { WorkspacePage } from "#dashboard/workspace/page/workspace-page.ts";

import { Shell } from "./shell.ts";

const Message = UiSchema.TaggedEnum({
  ArrivedProject: {},
  ArrivedProjects: {},
  CrashedPage: { key: Schema.String },
  EnteredProject: { isNew: Schema.Boolean, key: EntityKeySchema },
  LeftProject: { id: ProjectIdSchema },
  LoadedFlags: {},
  PickedProject: { route: WorkspaceRoute },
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

const statusOf = (
  loaded: ReturnType<typeof loadStatus>,
  { waits }: { readonly waits: boolean }
) => (loaded === "ready" && waits ? "loading" : loaded);

const RetryWorkspace = loadAgain(
  "workspace/RetryWorkspace",
  GetCurrentUser,
  ...staleProjects()
);

const hearLeft = hearTab(
  TabEvent.isAnyOf(["HiddenProject", "LeftProject"]),
  ({ id }) => Message.LeftProject({ id })
);

/**
 * The navigation, and the page of the `route` beside it. Until `isSignedIn` is true, it shows
 * nothing of the user. After the server refused the project, it shows nothing of that until the
 * server says that the person can see it. Then the page opens again, as after every way back: it can
 * show what the tab still knows while it loads that again. If the tab does not know the project of a new
 * address, it asks the server for it by its key before it says that there is none.
 */
export const WorkspacePages = Html.component({
  message: Message,
  model: Schema.Struct({
    attempt: Schema.Natural,
    crashedKey: Schema.String,
    hasLoadedFlags: Schema.Boolean,
    ...openProject.model,
  }),
  name: "WorkspacePages",
  props: Schema.Struct({ isSignedIn: Schema.Boolean, route: WorkspaceRoute }),
  queries: {
    ...openProject.queries,
    user: {
      args: () => ({}),
      query: GetCurrentUser,
    },
  },
  reads: { access: Access, signingOut: SigningOut },
  restore: (model, props) => ({
    ...model,
    ...openProject.restored(model, props),
  }),
}).make({
  init: ({ props }) => ({
    attempt: 0,
    crashedKey: "",
    hasLoadedFlags: false,
    ...openProject.init(props.route),
  }),
  onPropsChange: (props, previous) =>
    openProject.entering(props, previous).pipe(
      Option.map((entered) => Message.EnteredProject(entered)),
      Option.getOrUndefined
    ),
  subscriptions: (page) => [
    hearLeft,
    loadOtherPages,
    ...openProject.subscriptions(page, {
      onFirst: () => Message.ArrivedProjects(),
      onSingle: () => Message.ArrivedProject(),
    }),
  ],
  update: {
    ArrivedProject: (state) => {
      const { load, model, news } = openProject.heardSingle(state);

      const heard = Option.match(news, {
        onNone: () => state.evolve(model),
        onSome: (access) => state.evolve(model).send(Access, access),
      });

      return Option.match(load, {
        onNone: () => heard,
        onSome: (command) => heard.run(command),
      });
    },
    ArrivedProjects: (state) => {
      const { model, news } = openProject.heardFirst(state);

      return Option.match(news, {
        onNone: () => state.evolve(model),
        onSome: (heard) => state.evolve(model).send(Access, heard),
      });
    },
    CrashedPage: (state, { key }) => state.evolve({ crashedKey: key }),
    EnteredProject: (state, entered) => {
      const { load, model } = openProject.entered(state, entered);

      return Option.match(load, {
        onNone: () => state.evolve(model),
        onSome: (command) => state.evolve(model).run(command),
      });
    },
    LeftProject: (state, { id }) => {
      const { leave, model } = openProject.left(state, id);

      return Option.match(leave, {
        onNone: () => state.evolve(model),
        onSome: (command) =>
          state.evolve(model).run(command.pipe(Command.asNoop)),
      });
    },
    LoadedFlags: (state) => state.evolve({ hasLoadedFlags: true }),
    PickedProject: (state, { route }) =>
      state.run(Router.push(AppRoute, route).pipe(Command.asNoop)),
    PressedRetry: (state) =>
      state
        .evolve({ attempt: Num.increment })
        .send(Access, AccessNews.PressedRetry())
        .run(RetryWorkspace.make()),
    PressedSignOut: (state) =>
      state.send(SigningOut, SigningOutMessage.PressedSignOut()),
  },
  view: (html, model) => {
    const { attempt, crashedKey, hasLoadedFlags } = model;
    const { isSignedIn, route } = html.props;
    const { projects } = html.queries;
    const user = onlyIf(isSignedIn, html.queries.user);

    const {
      isShut,
      isStopped,
      linked,
      pageVisit,
      pending,
      project,
      searched,
      searchVisit,
      waitsForFlags,
    } = openProject.read(
      { model, props: html.props, queries: html.queries },
      html.reads.access
    );

    const data = Option.all({
      projects: AsyncResult.value(projects),
      user: AsyncResult.value(user),
    }).pipe(Option.map((loaded) => ({ ...loaded, project })));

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

    const status = statusOf(loadStatus(isShut ? pending : projects, user), {
      waits: waitsForFlags && !hasLoadedFlags,
    });

    const key = `${page?.key}#${attempt}${pageVisit}`;
    const hasCrashed = key === crashedKey;

    return Shell(html, {
      onEmit: { PickedProject: (picked) => Message.PickedProject(picked) },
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
              status: hasCrashed || isStopped ? "unknown" : status,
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
