import { mostRows } from "@louver/contracts/list/answer";
import * as Equal from "effect/Equal";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import type * as Query from "effect/ui/Query";

import { loadAgain } from "#dashboard/components/page-state/load.ts";

import { rowsStatus, shownIn } from "./loaded.ts";
import type { Answered, LoadedRows } from "./loaded.ts";

/** How many rows of a list a page asks for at first. */
export const firstRows = 50;

const growth = 2;

/** How many rows a page asks for when these are not enough. Each answer has all rows from the start, so the page asks for twice as many: then the way to the end of a long list takes few answers. */
export const moreRows = (shown: number) => Math.min(shown * growth, mostRows);

/** How many rows a page asks for, and the text that they answer. */
export interface RowsModel {
  readonly rows: { readonly count: number; readonly query: string };
}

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
 * What a page needs to show the rows of a list a part at a time. The `query` asks for the first rows.
 * `questionOf` says what the page has to ask for its address, or nothing as long as it does not know
 * that.
 *
 * Put `model`, `init` and `queries` into the component of the page. The rest needs a call of its own,
 * and nothing fails if one is missing:
 *
 * - `heard` after every answer. Without it, the list is empty whenever the next answer is on its way.
 * - `more` when the person came near the end of the rows. Without it, the list ends after the first ones.
 * - `repeat` when it is time to ask again after a problem.
 * - `restore` when somebody comes back to the page. Without it, the rows that were there before show first, also if they are old. It asks for as many rows as the person saw, so more rows that did not load do not take them away.
 * - `isReturning` for as long as those rows load again. Hold `Router.unsettled` meanwhile, or the page is too short to go back to the same place.
 *
 * `read` says what to draw: the `page` with the rows, how far it is with the question of its address,
 * and whether the rows can be old because the last request failed. With another `status` than `ready`
 * there are no rows to show. `target` is what `repeat` loads, for a page that loads more with it.
 */
export const pagedRows = <
  Self,
  Name extends string,
  Args extends Schema.Top,
  Answer extends Schema.Top,
  Failure extends Schema.Top,
  Question extends { readonly query: string },
  At,
>({
  query,
  questionOf,
}: {
  readonly query: Query.Service<Self, Name, Args, Answer, Failure>;
  readonly questionOf: (at: At) => Option.Option<Question>;
}) => {
  type Asking = At & { readonly model: RowsModel };

  const askedBy = (page: Asking) =>
    questionOf(page).pipe(
      Option.map((question) => {
        const { count, query: searched } = page.model.rows;

        return {
          question,
          rows: searched === question.query ? count : firstRows,
        };
      }),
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
      readonly queries: Pick<LoadedRows<Answered<Question>>, "current">;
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
    isReturning: ({
      model,
      queries,
    }: {
      readonly model: { readonly hasReturned: boolean };
      readonly queries: LoadedRows<unknown>;
    }) =>
      model.hasReturned &&
      !AsyncResult.isFailure(queries.current) &&
      rowsStatus(queries) === "loading",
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
      readonly queries: LoadedRows<Answered<{ readonly query: string }>>;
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
    }),
    read: <Shown extends Answered<unknown>>(
      page: At & { readonly queries: LoadedRows<Shown> }
    ) => {
      const shown = shownIn(page.queries);
      const hasFailed = AsyncResult.isFailure(page.queries.current);

      const isAnswered = Option.all([shown, questionOf(page)]).pipe(
        Option.exists(([answer, question]) =>
          Equal.equals(answer.question, question)
        )
      );

      return {
        answer: isAnswered ? "answered" : openAnswer(hasFailed),
        isOld: Option.isSome(shown) && hasFailed,
        page: Option.getOrUndefined(shown),
        status: rowsStatus(page.queries),
      } as const;
    },
    repeat: (page: Asking) =>
      loadAgain(`${query.key}/Repeat`, targetOf(page)).make(),
    restore: asLeft,
    target: targetOf,
  };
};
