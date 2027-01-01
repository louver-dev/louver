import { mostRows } from "@louver/contracts/list/answer";
import { queryOf } from "@louver/contracts/list/question";
import { isSearch } from "@louver/contracts/list/search";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import type * as Query from "effect/ui/Query";

import { loadStatus } from "#dashboard/components/page-state/load.ts";
import type { QueryResult } from "#dashboard/components/page-state/load.ts";
import { shownIn } from "#dashboard/projects/queries/paged/loaded.ts";
import type {
  Answered,
  LoadedRows,
} from "#dashboard/projects/queries/paged/loaded.ts";
import { pagedRows } from "#dashboard/projects/queries/paged/rows.ts";
import type { Translator } from "#dashboard/texts/i18n.ts";

import type { PickerWords } from "./count-words.ts";

/** A row in the list of a picker. */
export const PickerRowSchema = Schema.Struct({
  label: Schema.String,
  note: Schema.optional(Schema.String),
  value: Schema.String,
});

/**
 * What a picker has for its search. The `rows` are the last ones that arrived. They belong to the
 * search only with `isAnswered`. `none` says why there are no rows, and `count` how many there are.
 * `problem` says that the rows load, or after a failure why they do not. `isFailed` stays while the
 * picker tries again, and `isWaiting` comes back then.
 */
export const FoundRowsSchema = Schema.Struct({
  count: Schema.String,
  hasMore: Schema.Boolean,
  isAnswered: Schema.Boolean,
  isFailed: Schema.Boolean,
  isWaiting: Schema.Boolean,
  none: Schema.String,
  problem: Schema.String,
  rows: Schema.Array(PickerRowSchema),
});

/** An answer to the search of a picker. */
export interface PickerPage<Row> {
  readonly asked: number;
  readonly count: number;
  readonly question: { readonly query: string };
  readonly rows: readonly Row[];
  readonly total: number;
}

const unavailableText = (i18n: Translator, current: QueryResult) => {
  const status = loadStatus(
    AsyncResult.isFailure(current)
      ? AsyncResult.failure(current.cause)
      : AsyncResult.initial(true)
  );

  return i18n.text(`unavailable.${status === "ready" ? "loading" : status}`);
};

const countIn = (
  i18n: Translator,
  words: PickerWords,
  { count, question, total }: Omit<PickerPage<unknown>, "asked" | "rows">
) => {
  if (count > mostRows) {
    return words.mostShown(i18n.number(mostRows));
  }

  return isSearch(question.query)
    ? words.hits({ count: total, shown: i18n.number(count) })
    : words.all(total);
};

const withTop = (
  top: readonly (typeof PickerRowSchema.Type)[],
  rows: readonly (typeof PickerRowSchema.Type)[]
) =>
  Arr.dedupeWith([...top, ...rows], (one, other) => one.value === other.value);

/** The search of a picker, and what it has loaded. */
export interface FoundOptions<Row> {
  readonly i18n: Translator;
  readonly loaded: LoadedRows<PickerPage<Row>>;
  readonly query: string;
  /** Makes a row of the list. */
  readonly rowOf: (row: Row) => typeof PickerRowSchema.Type;
  /** These rows stand above the others while the person looks for nothing. */
  readonly top?: readonly (typeof PickerRowSchema.Type)[];
  readonly words: PickerWords;
}

/** What a picker that searches for `query` has to show. */
export const foundRows = <Row>(options: FoundOptions<Row>) => {
  const { i18n, loaded, query, rowOf, top = [], words } = options;
  const { current } = loaded;
  const isFailed = AsyncResult.isFailure(current);
  const last = shownIn(loaded);

  const answer = Option.filter(
    last,
    ({ question }) => question.query === queryOf(query)
  );

  const isAnswered = Option.isSome(answer);

  const about = Option.match(last, {
    onNone: () => ({ count: "", none: "" }),
    onSome: (page) => ({
      count: countIn(i18n, words, page),
      none: page.total === 0 ? words.none : words.noHits(page.question.query),
    }),
  });

  const shown = Option.filter(last, () => isAnswered || !isFailed);

  const rows = shown.pipe(
    Option.map((page) => Arr.map(page.rows, (row) => rowOf(row))),
    Option.getOrElse(Arr.empty)
  );

  const answered = Option.match(shown, {
    onNone: () => query,
    onSome: ({ question }) => question.query,
  });

  const found: typeof FoundRowsSchema.Type = {
    ...about,
    hasMore:
      !isFailed &&
      Option.exists(
        answer,
        (page) => page.rows.length < Math.min(page.count, mostRows)
      ),
    isAnswered,
    isFailed,
    isWaiting: !isAnswered && (!isFailed || current.waiting),
    problem: unavailableText(i18n, current),
    rows: isSearch(answered) ? rows : withTop(top, rows),
  };

  return found;
};

/**
 * `pagedRows` for a picker. It asks for the first rows only while the list `isShown`. `questionOf` makes
 * the question for the text that the person typed. Put `closed` into the model when the list is gone,
 * and `searched` when the person types: the rows then stay until the answer arrives. `more` asks for nothing after a request failed, because the list tries that one again.
 */
export const pickerRows = <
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
  readonly questionOf: (at: At, typed: string) => Question;
}) => {
  const rows = pagedRows({
    query,
    questionOf: (
      at: At & {
        readonly model: { readonly isShown: boolean; readonly query: string };
      }
    ) =>
      at.model.isShown
        ? Option.some(questionOf(at, queryOf(at.model.query)))
        : Option.none(),
  });

  return {
    closed: { ...rows.init, isShown: false, query: "" },
    heard: rows.heard,
    model: { ...rows.model, isShown: Schema.Boolean, query: Schema.String },
    more: (page: Parameters<typeof rows.more>[0]) =>
      AsyncResult.isSuccess(page.queries.current)
        ? rows.more(page)
        : { rows: page.model.rows },
    queries: rows.queries,
    searched: <Held>(
      page: {
        readonly model: { readonly held?: Held };
        readonly queries: Pick<LoadedRows<Answered<Question>>, "current">;
      },
      typed: string
    ) => ({ ...rows.heard(page), query: typed }),
  };
};
