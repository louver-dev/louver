import type { EnvironmentId, ProjectId } from "@louver/contracts/id";
import type { EntityKey } from "@louver/contracts/key";
import { mostRows } from "@louver/contracts/list/answer";
import type { ListQuestionSchema } from "@louver/contracts/list/question";
import * as Arr from "effect/Array";
import * as Equal from "effect/Equal";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import type * as Query from "effect/ui/Query";

import { CurrentTime } from "#dashboard/api/current-time.ts";
import {
  loadAgain,
  loadStatus,
} from "#dashboard/components/page-state/load.ts";
import type { QueryResult } from "#dashboard/components/page-state/load.ts";
import { environmentAt } from "#dashboard/projects/environment-at.ts";

import { ListEnvironments, ofProject } from "./project/list-environments.ts";
import { WatchVersion } from "./project/watch-version.ts";

/** How many rows of a list a page asks for at first. */
export const firstRows = 50;

const growth = 2;

/** How many rows a page asks for when these are not enough. Each answer has all rows from the start, so the page asks for twice as many: then the way to the end of a long list takes few answers. */
export const moreRows = (shown: number) => Math.min(shown * growth, mostRows);

/** What a page of a list has loaded. `current` answers the question of the address, and `held` is the last answer that arrived. */
export interface LoadedList<Answer> {
  readonly current: AsyncResult.AsyncResult<Answer, { readonly _tag: string }>;
  readonly environments: Query.Result<typeof ListEnvironments>;
  readonly held: AsyncResult.AsyncResult<Answer, { readonly _tag: string }>;
  readonly now: Query.Result<typeof CurrentTime>;
  readonly version: Query.Result<typeof WatchVersion>;
}

interface Placed {
  readonly environmentIds: Option.Option<readonly EnvironmentId[]>;
  readonly question: { readonly environmentId: EnvironmentId };
}

const shownIn = <Answer extends Placed>({
  current,
  environments,
  held,
}: Pick<LoadedList<Answer>, "current" | "environments" | "held">) => {
  const known = AsyncResult.getOrElse(environments, Arr.empty);

  return current.pipe(
    AsyncResult.value,
    Option.orElse(() => AsyncResult.value(held)),
    Option.filter(
      ({ environmentIds, question: { environmentId } }) =>
        Arr.some(known, ({ id }) => id === environmentId) &&
        Option.match(environmentIds, {
          onNone: () => true,
          onSome: Arr.contains(environmentId),
        })
    )
  );
};

const withoutValue = (result: QueryResult) =>
  AsyncResult.isFailure(result)
    ? AsyncResult.failure(result.cause, { waiting: result.waiting })
    : AsyncResult.initial(true);

const openAnswer = (hasFailed: boolean) => (hasFailed ? "failed" : "waiting");

/**
 * What the page of a list needs to show a part of it at a time. The `query` asks for the first rows,
 * and `questionOf` says what the page has to ask for its address in one environment.
 *
 * Put `model`, `init` and `queries` into the component of the page. The rest needs a call of its own,
 * and nothing fails if one is missing:
 *
 * - `heard` after every answer. Without it, the list is empty whenever the next answer is on its way.
 * - `more` when the person came near the end of the rows. Without it, the list ends after the first ones.
 * - `retry` when the person tries again after a problem.
 * - `restore` when somebody comes back to the page. Without it, the rows that were there before show first, also if they are old.
 * - `isReturning` for as long as those rows load again. Hold `Router.unsettled` meanwhile, or the page is too short to go back to the same place.
 *
 * `read` says what to draw: the `page` with the rows, how far it is with the question of its address,
 * and whether the rows can be old. With another `status` than `ready` there are no rows to show. The
 * rows of an environment that is gone never count, so nobody sees them under the name of another one.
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
  Route extends { readonly search: { readonly env?: EntityKey } },
>({
  query,
  questionOf,
}: {
  readonly query: Query.Service<Self, Name, Args, Answer, Failure>;
  readonly questionOf: (
    route: Route,
    place: Omit<typeof ListQuestionSchema.Type, "query">
  ) => Question;
}) => {
  type Language = (typeof ListQuestionSchema.Type)["language"];

  interface InProject {
    readonly props: {
      readonly project: { readonly id: ProjectId };
      readonly route: Route;
    };
    readonly queries: Pick<LoadedList<unknown>, "environments">;
  }

  interface InLanguage extends InProject {
    readonly reads: { readonly i18n: { readonly language: Language } };
  }

  interface RowsModel {
    readonly rows: { readonly count: number; readonly query: string };
  }

  interface Answered {
    readonly asked: number;
    readonly environmentIds: Option.Option<readonly EnvironmentId[]>;
    readonly question: Question;
    readonly rows: readonly unknown[];
  }

  type Loaded = LoadedList<Answered>;

  const environmentIn = ({ props, queries }: InProject) =>
    AsyncResult.value(queries.environments).pipe(
      Option.flatMap((known) => environmentAt(known, props.route.search.env))
    );

  const questionAt = (page: InLanguage) =>
    Option.map(environmentIn(page), ({ id }) =>
      questionOf(page.props.route, {
        environmentId: id,
        language: page.reads.i18n.language,
        projectId: page.props.project.id,
      })
    );

  const statusOf = (
    page: Omit<InProject, "queries"> & { readonly queries: Loaded }
  ) => {
    const { current, environments, now } = page.queries;

    if (
      Option.isSome(shownIn(page.queries)) ||
      Option.isNone(environmentIn(page))
    ) {
      return loadStatus(environments, now);
    }

    return loadStatus(
      environments,
      now,
      withoutValue(AsyncResult.isSuccess(current) ? environments : current)
    );
  };

  return {
    heard: <Held>({
      model,
      queries,
    }: {
      readonly model: { readonly held?: Held };
      readonly queries: Pick<Loaded, "current">;
    }) => ({
      held: queries.current.pipe(
        AsyncResult.value,
        Option.match({
          onNone: () => model.held,
          onSome: ({ asked, question }) => ({ ...question, rows: asked }),
        })
      ),
    }),
    init: { hasReturned: false, rows: { count: firstRows, query: "" } },
    isReturning: ({
      model,
      ...page
    }: Omit<InProject, "queries"> & {
      readonly model: { readonly hasReturned: boolean };
      readonly queries: Loaded;
    }) =>
      model.hasReturned &&
      !AsyncResult.isFailure(page.queries.current) &&
      statusOf(page) === "loading",
    model: {
      hasReturned: Schema.Boolean,
      held: Schema.optional(query.args),
      rows: Schema.Struct({ count: Schema.Natural, query: Schema.String }),
    },
    more: ({
      model,
      queries,
    }: {
      readonly model: RowsModel;
      readonly queries: Pick<Loaded, "current" | "environments" | "held">;
    }) =>
      Option.match(shownIn(queries), {
        onNone: () => ({ rows: model.rows }),
        onSome: ({ question, rows }) => ({
          rows: { count: moreRows(rows.length), query: question.query },
        }),
      }),
    queries: <M>(onChange: () => M) => ({
      current: {
        onChange,
        query,
        args: ({
          model: { rows },
          ...page
        }: InLanguage & { readonly model: RowsModel }) =>
          questionAt(page).pipe(
            Option.map((question) => ({
              ...question,
              rows: rows.query === question.query ? rows.count : firstRows,
            })),
            Option.getOrUndefined
          ),
        dropPrevious: true as const,
        restore: false as const,
      },
      environments: { onChange, args: ofProject, query: ListEnvironments },
      held: {
        query,
        args: ({
          model,
        }: {
          readonly model: { readonly held?: Args["Type"] | undefined };
        }) => model.held,
        dropPrevious: true as const,
        restore: false as const,
      },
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
      const { current, version } = page.queries;
      const shown = shownIn(page.queries);
      const hasFailed = AsyncResult.isFailure(current);
      const isLost = !AsyncResult.isInitial(version) && version.waiting;

      const isAnswered = Option.all([shown, questionAt(page)]).pipe(
        Option.exists(([answer, question]) =>
          Equal.equals(answer.question, question)
        )
      );

      return {
        answer: isAnswered ? "answered" : openAnswer(hasFailed),
        isOld: Option.isSome(shown) && (hasFailed || isLost),
        page: Option.getOrUndefined(shown),
        status: statusOf(page),
      } as const;
    },
    restore: <Model extends { readonly held?: unknown }>({
      held: _,
      ...model
    }: Model) => ({ ...model, hasReturned: true }),
    retry: loadAgain(
      `${query.key}/Retry`,
      ListEnvironments,
      query,
      WatchVersion
    ),
  };
};
