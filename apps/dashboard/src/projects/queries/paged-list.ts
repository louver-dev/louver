import type { EnvironmentId, ProjectId } from "@louver/contracts/id";
import type { EntityKey } from "@louver/contracts/key";
import { mostRows } from "@louver/contracts/list/answer";
import { queryOf } from "@louver/contracts/list/question";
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
  withoutValue,
} from "#dashboard/components/page-state/load.ts";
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

/** How far a list is with its question. With `answered` it shows the rows that the address asks for. */
export const AnswerSchema = Schema.Literals(["answered", "failed", "waiting"]);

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

const statusOf = (
  queries: LoadedList<Placed>,
  environment: Option.Option<unknown>
) => {
  const { current, environments, now } = queries;

  if (Option.isSome(shownIn(queries)) || Option.isNone(environment)) {
    return loadStatus(environments, now);
  }

  return loadStatus(
    environments,
    now,
    withoutValue(AsyncResult.isSuccess(current) ? environments : current)
  );
};

const asLeft = <
  Model extends {
    readonly held?:
      | { readonly question: { readonly query: string }; readonly rows: number }
      | undefined;
    readonly rows: { readonly count: number; readonly query: string };
  },
>({
  held,
  ...model
}: Model) => {
  const { count, query } = model.rows;
  const seen = held?.question.query === query ? held.rows : count;

  return {
    ...model,
    hasReturned: true,
    rows: { count: Math.min(count, seen), query },
  };
};

const openAnswer = (hasFailed: boolean) => (hasFailed ? "failed" : "waiting");

/**
 * What the page of a list needs to show a part of it at a time. The `query` asks for the first rows,
 * and `questionOf` adds to the question of every list what only this one asks.
 *
 * Put `model`, `init` and `queries` into the component of the page. The rest needs a call of its own,
 * and nothing fails if one is missing:
 *
 * - `heard` after every answer. Without it, the list is empty whenever the next answer is on its way.
 * - `more` when the person came near the end of the rows. Without it, the list ends after the first ones.
 * - `refresh` when the project has a new version.
 * - `repeat` when it is time to ask again after a problem.
 * - `retry` when the person tries again after a problem.
 * - `restore` when somebody comes back to the page. Without it, the rows that were there before show first, also if they are old. It asks for as many rows as the person saw, so more rows that did not load do not take them away.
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

  interface RowsModel {
    readonly rows: { readonly count: number; readonly query: string };
  }

  type Asking = InLanguage & { readonly model: RowsModel };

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

  const questionAt = (page: InLanguage) =>
    Option.map(environmentIn(page), ({ id }) =>
      questionOf(page.props.route, {
        environmentId: id,
        language: page.reads.i18n.language,
        projectId: page.props.project.id,
        query: queryOf(page.props.route.search.query),
      })
    );

  const askedBy = ({ model: { rows }, ...page }: Asking) =>
    questionAt(page).pipe(
      Option.map((question) => ({
        question,
        rows: rows.query === question.query ? rows.count : firstRows,
      })),
      Option.getOrUndefined
    );

  const targetOf = (page: Asking) => {
    const asked = askedBy(page);

    return asked === undefined ? query : query.entry(asked);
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
          onSome: ({ asked, question }) => ({ question, rows: asked }),
        })
      ),
    }),
    init: { hasReturned: false, rows: { count: firstRows, query: "" } },
    isReturning: (
      page: Omit<InProject, "queries"> & {
        readonly model: { readonly hasReturned: boolean };
        readonly queries: Loaded;
      }
    ) =>
      page.model.hasReturned &&
      !AsyncResult.isFailure(page.queries.current) &&
      statusOf(page.queries, environmentIn(page)) === "loading",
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
        args: askedBy,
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
        status: statusOf(page.queries, environmentIn(page)),
      } as const;
    },
    refresh: () => loadAgain(`${key}/Refresh`, query, ...alsoStale).make(),
    restore: asLeft,
    repeat: (page: Asking) => loadAgain(`${key}/Repeat`, targetOf(page)).make(),
    retry: (page: Asking) =>
      loadAgain(
        `${key}/Retry`,
        ListEnvironments,
        targetOf(page),
        WatchVersion
      ).make(),
  };
};
