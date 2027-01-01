import { ProjectIdSchema } from "@louver/contracts/id";
import type { ProjectId } from "@louver/contracts/id";
import type { EntityKey } from "@louver/contracts/key";
import type { ProjectByKeySchema } from "@louver/contracts/list/projects/answer";
import type { ProjectSchema } from "@louver/contracts/project/project";
import * as Arr from "effect/Array";
import * as Equal from "effect/Equal";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import * as Subscription from "effect/ui/Subscription";

import { withoutValue } from "#dashboard/components/page-state/load.ts";
import { AccessNews } from "#dashboard/domain/project-access.ts";
import type { ProjectAccessSchema } from "#dashboard/domain/project-access.ts";
import { LeaveProject } from "#dashboard/projects/changes/leave-project.ts";
import {
  FindProjects,
  RefreshProjects,
  firstProjects,
  hasAllProjects,
} from "#dashboard/projects/queries/projects/find-projects.ts";
import { GetProject } from "#dashboard/projects/queries/projects/get-project.ts";
import type { WorkspaceRoute } from "#dashboard/routes.ts";

import { LastProject } from "./last-project.ts";
import type { WithLast } from "./last-project.ts";
import { loadLost } from "./load-projects.ts";
import { accessTo, needsProject, projectKeyOf } from "./project-in-view.ts";
import {
  isFresh,
  isLost,
  rowsIn,
  singleWith,
  withKey,
} from "./project-results.ts";
import type { ProjectResults } from "./project-results.ts";

/** The component of the page, as far as it knows projects. */
export interface Workspace {
  readonly model: WithLast & { readonly gone: Option.Option<ProjectId> };
  readonly props: { readonly route: typeof WorkspaceRoute.Type };
  readonly queries: ProjectResults;
}

type Project = typeof ProjectSchema.Type;

const wantedKey = ({ model, props }: Pick<Workspace, "model" | "props">) =>
  Option.orElse(projectKeyOf(props.route), () => LastProject.keyOf(model));

const farKeyOf = ({
  queries,
  ...page
}: Pick<Workspace, "model" | "props"> & {
  readonly queries: Pick<ProjectResults, "projects">;
}) =>
  Option.filter(
    wantedKey(page),
    (key) =>
      queries.projects.pipe(AsyncResult.value, Option.isSome) &&
      Option.isNone(withKey(queries, key))
  );

const answerFor = ({ model, queries }: Workspace, key: EntityKey) =>
  Option.match(withKey(queries, key), {
    onNone: () => {
      const single = singleWith(queries, key);

      return isFresh(single)
        ? Option.some(single.value)
        : LastProject.answerOf(model);
    },
    onSome: (project) => Option.some({ project: Option.some(project) }),
  });

const hasFailed = (workspace: Workspace) =>
  Option.exists(farKeyOf(workspace), (key) =>
    isLost(singleWith(workspace.queries, key))
  );

const firstIn = ({ model, queries }: Workspace) =>
  Arr.findFirst(rowsIn(queries), ({ id }) => !Option.contains(model.gone, id));

const find = (workspace: Workspace) => {
  const { props, queries } = workspace;
  const wanted = wantedKey(workspace);
  const answer = Option.flatMap(wanted, (key) => answerFor(workspace, key));

  const isSettled = Option.isNone(wanted)
    ? queries.projects.pipe(AsyncResult.value, Option.isSome)
    : Option.isSome(answer);

  const showsFirst = isSettled
    ? Option.isNone(projectKeyOf(props.route))
    : !needsProject(props.route) && hasFailed(workspace);

  return {
    isSettled,
    project: answer.pipe(
      Option.flatMap(({ project }) => project),
      Option.orElse(() => (showsFirst ? firstIn(workspace) : Option.none())),
      Option.getOrUndefined
    ),
  };
};

const arrivedAt = (at: number, projects: readonly Project[]) =>
  AccessNews.ArrivedProjects({
    at,
    projectIds: Arr.map(projects, ({ id }) => id),
  });

const learnt = (
  { model, queries: { projects } }: Workspace,
  {
    timestamp,
    value,
  }: AsyncResult.Success<typeof ProjectByKeySchema.Type, unknown>
) => {
  const isListOld = Option.isSome(value.project)
    ? projects.pipe(AsyncResult.value, Option.exists(hasAllProjects))
    : projects.waiting;

  return {
    load: isListOld ? Option.some(RefreshProjects.make()) : Option.none(),
    model: Option.match(value.project, {
      onNone: () => LastProject.missed(model),
      onSome: (project) => LastProject.found(model, project),
    }),
    news: value.project.pipe(
      Option.map((project) => arrivedAt(timestamp, [project])),
      Option.orElse(() =>
        LastProject.answerOf(model).pipe(
          Option.flatMap(({ project }) => project),
          Option.map(({ id }) => AccessNews.MissedProject({ projectId: id }))
        )
      )
    ),
  };
};

/**
 * Finds the project of the page among the first projects, which every page loads. If it is not one of
 * them, it asks the server for it by its key, and only that answer says that the project is missing.
 * Until then the page waits, or stays open if it was open before.
 *
 * Put `model`, `init` and `queries` into the component of the page, and `subscriptions` too, which say
 * when an answer is there. Call `entered` when the address has another project, and `heardFirst` and
 * `heardSingle` for the answers: they give the next model, the `news` for `Access`, and a command in
 * `load` if the page needs another answer.
 */
export const openProject = {
  /** The project of the page that the person opens with `props`, if it belongs to one. With `isNew`, the page before did not belong to it. */
  entering: ({ route }: Workspace["props"], previous: Workspace["props"]) =>
    projectKeyOf(route).pipe(
      Option.filter(() => !Equal.equals(route, previous.route)),
      Option.map((key) => ({
        isNew: !Option.contains(projectKeyOf(previous.route), key),
        key,
      }))
    ),
  /** The person opened a page of the project with this key. An answer that got lost is asked for again, and also the one that the project is missing. */
  entered: (
    workspace: Workspace,
    { isNew, key }: { readonly isNew: boolean; readonly key: EntityKey }
  ) => {
    const { model, queries } = workspace;

    if (!isNew) {
      const isGone = Option.exists(answerFor(workspace, key), ({ project }) =>
        Option.isNone(project)
      );

      return {
        load: loadLost({
          first: false,
          single: isGone || hasFailed(workspace),
        }),
        model: isGone ? LastProject.unanswered(model) : model,
      };
    }

    return {
      load: loadLost({
        first: isLost(queries.projects),
        single: hasFailed(workspace),
      }),
      model: Option.contains(LastProject.keyOf(model), key)
        ? model
        : Option.match(withKey(queries, key), {
            onNone: () => LastProject.opened(Option.some(key)),
            onSome: LastProject.openedKnown,
          }),
    };
  },
  heardFirst: (workspace: Workspace) => {
    const { model, queries } = workspace;
    const { projects } = queries;

    const { last } = wantedKey(workspace).pipe(
      Option.flatMap((key) => withKey(queries, key)),
      Option.match({
        onNone: () => model,
        onSome: (project) => LastProject.found(model, project),
      })
    );

    return isFresh(projects)
      ? {
          model: { gone: Option.none(), last },
          news: Option.some(arrivedAt(projects.timestamp, projects.value.rows)),
        }
      : { model: { gone: model.gone, last }, news: Option.none() };
  },
  heardSingle: (workspace: Workspace) => {
    const { model, queries } = workspace;

    return farKeyOf(workspace).pipe(
      Option.flatMap((key) => {
        const single = singleWith(queries, key);

        return isFresh(single)
          ? Option.some(learnt(workspace, single))
          : Option.none();
      }),
      Option.getOrElse(() => ({
        load: Option.none(),
        news: Option.none(),
        model,
      }))
    );
  },
  init: (route: typeof WorkspaceRoute.Type) => ({
    ...LastProject.opened(projectKeyOf(route)),
    gone: Option.none(),
  }),
  /** The project `goneId` is not there any more. If the page belongs to it, `leave` opens another one. The start page passes it over until the next answer about the first projects arrives. */
  left: (workspace: Workspace, goneId: ProjectId) => {
    const { model, props } = workspace;

    if (!LastProject.isSeen(model, goneId)) {
      return { leave: Option.none(), model };
    }

    return {
      leave: Option.map(projectKeyOf(props.route), (projectKey) =>
        LeaveProject.make({ projectKey })
      ),
      model: {
        ...LastProject.opened(Option.none()),
        gone: Option.some(goneId),
      },
    };
  },
  model: { gone: Schema.Option(ProjectIdSchema), last: LastProject.Schema },
  queries: {
    projects: { args: () => firstProjects, query: FindProjects },
    single: {
      args: (page: Parameters<typeof farKeyOf>[0]) =>
        farKeyOf(page).pipe(
          Option.map((key) => ({ key })),
          Arr.fromOption
        ),
      queryMany: GetProject,
      restore: false as const,
    },
  },
  /** The project of the page with what may show of it, and the result to wait for while the page `isShut`. */
  read: (workspace: Workspace, access: typeof ProjectAccessSchema.Type) => {
    const { props, queries } = workspace;
    const found = find(workspace);

    return {
      ...accessTo(found, { access, route: props.route }),
      project: found.project,
      pending: Option.match(farKeyOf(workspace), {
        onNone: () => withoutValue(queries.projects),
        onSome: (key) => withoutValue(singleWith(queries, key)),
      }),
    };
  },
  /** What the history of the browser gives back: which project was the last one, but not what the server said about it. */
  restored: (model: Workspace["model"], { route }: Workspace["props"]) =>
    LastProject.opened(wantedKey({ model, props: { route } })),
  subscriptions: <First, Single>(
    workspace: Workspace,
    messages: {
      readonly onFirst: () => First;
      readonly onSingle: () => Single;
    }
  ) => {
    const { projects } = workspace.queries;

    const hearSingle = Option.map(farKeyOf(workspace), (key) => {
      const single = singleWith(workspace.queries, key);

      return (
        isFresh(single) &&
        Subscription.make(`HearSingle ${key}`, single.timestamp, () =>
          Stream.sync(messages.onSingle)
        )
      );
    });

    return [
      projects.pipe(AsyncResult.value, Option.isSome) &&
        Subscription.make(
          "HearFirst",
          isFresh(projects) && projects.timestamp,
          () => Stream.sync(messages.onFirst)
        ),
      Option.getOrElse(hearSingle, () => false as const),
    ];
  },
};
