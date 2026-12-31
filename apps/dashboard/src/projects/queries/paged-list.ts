import type { EnvironmentId, ProjectId } from "@louver/contracts/id";
import type { EntityKey } from "@louver/contracts/key";
import { queryOf } from "@louver/contracts/list/question";
import type { ListQuestionSchema } from "@louver/contracts/list/question";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import type * as Schema from "effect/Schema";
import type * as Query from "effect/ui/Query";

import { CurrentTime } from "#dashboard/api/current-time.ts";
import {
  loadAgain,
  loadStatus,
  withoutValue,
} from "#dashboard/components/page-state/load.ts";
import { environmentAt } from "#dashboard/projects/environment-at.ts";

import { rowsStatus } from "./paged/loaded.ts";
import type { LoadedRows } from "./paged/loaded.ts";
import { pagedRows } from "./paged/rows.ts";
import { ListEnvironments, ofProject } from "./project/list-environments.ts";
import { WatchVersion } from "./project/watch-version.ts";

/** What a page of a list of a project has loaded. */
export interface LoadedList<Answer> extends LoadedRows<Answer> {
  readonly environments: Query.Result<typeof ListEnvironments>;
  readonly now: Query.Result<typeof CurrentTime>;
  readonly version: Query.Result<typeof WatchVersion>;
}

interface Placed {
  readonly environmentIds: Option.Option<readonly EnvironmentId[]>;
  readonly question: { readonly environmentId: EnvironmentId };
}

const withoutGone = <Answer extends Placed>({
  current,
  environments,
  held,
}: Pick<LoadedList<Answer>, "current" | "environments" | "held">) => {
  const known = AsyncResult.getOrElse(environments, Arr.empty);

  const isGone = ({ environmentIds, question: { environmentId } }: Answer) =>
    !Arr.some(known, ({ id }) => id === environmentId) ||
    Option.exists(environmentIds, (ids) => !Arr.contains(ids, environmentId));

  const kept = (result: typeof current) => {
    if (!result.pipe(AsyncResult.value, Option.exists(isGone))) {
      return result;
    }

    return withoutValue(AsyncResult.isSuccess(result) ? environments : result);
  };

  return { environments, current: kept(current), held: kept(held) };
};

/**
 * `pagedRows` for a list that belongs to a project and shows one environment. The `query` asks for the
 * first rows, and `questionOf` adds to the question of every list what only this one asks.
 *
 * Besides the calls of `pagedRows`, the page makes these, and nothing fails if one is missing:
 *
 * - `refresh` when the project has a new version.
 * - `retry` when the person tries again after a problem.
 *
 * The rows can also be old because the connection is lost. The rows of an environment that is gone
 * never count, so nobody sees them under the name of another one.
 */
export const pagedList = <
  Self,
  Name extends string,
  Args extends Schema.Top,
  Answer extends Schema.Top,
  Failure extends Schema.Top,
  Question extends Pick<
    typeof ListQuestionSchema.Type,
    "environmentId" | "query"
  >,
  Route extends {
    readonly search: { readonly env?: EntityKey; readonly query: string };
  },
>({
  alsoStale,
  query,
  questionOf,
}: {
  /** What else a new version of the project can change on the page. */
  readonly alsoStale: readonly Query.Target[];
  readonly query: Query.Service<Self, Name, Args, Answer, Failure>;
  readonly questionOf: (
    route: Route,
    question: typeof ListQuestionSchema.Type
  ) => Question;
}) => {
  const { key } = query;

  interface InProject {
    readonly props: {
      readonly project: { readonly id: ProjectId };
      readonly route: Route;
    };
    readonly queries: Pick<LoadedList<unknown>, "environments">;
  }

  interface InLanguage extends InProject {
    readonly reads: {
      readonly i18n: Pick<typeof ListQuestionSchema.Type, "language">;
    };
  }

  interface Answered extends Placed {
    readonly asked: number;
    readonly question: Question;
    readonly rows: readonly unknown[];
  }

  type Loaded = LoadedList<Answered>;

  const environmentIn = ({ props, queries }: InProject) =>
    AsyncResult.value(queries.environments).pipe(
      Option.flatMap((known) => environmentAt(known, props.route.search.env))
    );

  const rows = pagedRows({
    query,
    questionOf: (page: InLanguage) =>
      Option.map(environmentIn(page), ({ id }) =>
        questionOf(page.props.route, {
          environmentId: id,
          language: page.reads.i18n.language,
          projectId: page.props.project.id,
          query: queryOf(page.props.route.search.query),
        })
      ),
  });

  const statusOf = (
    page: Omit<InProject, "queries"> & { readonly queries: Loaded }
  ) => {
    const { environments, now } = page.queries;
    const kept = withoutGone(page.queries);

    return Option.isNone(environmentIn(page)) || rowsStatus(kept) === "ready"
      ? loadStatus(environments, now)
      : loadStatus(environments, now, kept.current);
  };

  return {
    ...rows,
    isReturning: (
      page: Omit<InProject, "queries"> & {
        readonly model: { readonly hasReturned: boolean };
        readonly queries: Loaded;
      }
    ) =>
      page.model.hasReturned &&
      !AsyncResult.isFailure(page.queries.current) &&
      statusOf(page) === "loading",
    more: ({
      model,
      queries,
    }: {
      readonly model: Parameters<typeof rows.more>[0]["model"];
      readonly queries: Pick<Loaded, "current" | "environments" | "held">;
    }) => rows.more({ model, queries: withoutGone(queries) }),
    queries: <M>(onChange: () => M) => ({
      ...rows.queries(onChange),
      environments: { onChange, args: ofProject, query: ListEnvironments },
      now: { onChange, args: () => ({}), query: CurrentTime },
      version: {
        onChange,
        args: ofProject,
        query: WatchVersion,
        restore: false as const,
      },
    }),
    read: <Shown extends Answered>(
      page: Omit<InLanguage, "queries"> & {
        readonly queries: LoadedList<Shown>;
      }
    ) => {
      const { props, queries, reads } = page;
      const { version } = queries;
      const isLost = !AsyncResult.isInitial(version) && version.waiting;

      const list = rows.read({
        props,
        reads,
        queries: withoutGone(queries),
      });

      return {
        ...list,
        isOld: list.isOld || (list.page !== undefined && isLost),
        status: statusOf(page),
      } as const;
    },
    refresh: () => loadAgain(`${key}/Refresh`, query, ...alsoStale).make(),
    retry: (page: Parameters<typeof rows.target>[0]) =>
      loadAgain(
        `${key}/Retry`,
        ListEnvironments,
        rows.target(page),
        WatchVersion
      ).make(),
  };
};
