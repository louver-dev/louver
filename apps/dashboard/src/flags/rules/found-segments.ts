import { mostRows } from "@louver/contracts/list/answer";
import { queryOf } from "@louver/contracts/list/question";
import { isSearch } from "@louver/contracts/list/search";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import type * as Query from "effect/ui/Query";

import { loadStatus } from "#dashboard/components/page-state/load.ts";
import type { ListSegments } from "#dashboard/projects/queries/segments/list-segments.ts";
import { segmentsTexts } from "#dashboard/texts/areas/segments/segments-texts.ts";
import type { Translator } from "#dashboard/texts/i18n.ts";

/** What a picker has loaded. `found` answers its search, and `held` is the last answer that arrived. */
export interface FoundSegments {
  readonly found: Query.Result<typeof ListSegments>;
  readonly held: Query.Result<typeof ListSegments>;
}

/** The newest segments that are there: the ones of `found`, or as long as it has none, the ones of `held`. */
export const lastPage = ({ found, held }: FoundSegments) =>
  AsyncResult.value(found).pipe(Option.orElse(() => AsyncResult.value(held)));

/** The segments for this search, if they are there. */
export const pageFor = (loaded: FoundSegments, query: string) =>
  lastPage(loaded).pipe(
    Option.filter(({ question }) => question.query === queryOf(query))
  );

/** Whether the last request got no answer, and no other one is on its way. */
export const hasFailed = (found: FoundSegments["found"]) =>
  AsyncResult.isFailure(found) && !found.waiting;

const unavailableText = (i18n: Translator, found: FoundSegments["found"]) => {
  const status = loadStatus(
    AsyncResult.isFailure(found)
      ? AsyncResult.failure(found.cause)
      : AsyncResult.initial(true)
  );

  return i18n.text(`unavailable.${status === "ready" ? "loading" : status}`);
};

const reasonFor = (
  i18n: Translator,
  { question, total }: typeof ListSegments.success.Type
) => {
  const { text } = segmentsTexts(i18n);

  return total === 0
    ? text("list.noneTitle")
    : text("list.noHits", { query: question.query });
};

const countIn = (
  i18n: Translator,
  { count, question, total }: typeof ListSegments.success.Type
) => {
  const { text } = segmentsTexts(i18n);

  if (count > mostRows) {
    return text("list.mostShown", { rows: i18n.number(mostRows) });
  }

  return isSearch(question.query)
    ? text("countOf", { count: total, shown: i18n.number(count) })
    : text("count", { count: total });
};

const itemsIn = (loaded: FoundSegments, query: string) => {
  const isEarly = Option.isNone(pageFor(loaded, query));

  const rows =
    isEarly && AsyncResult.isFailure(loaded.found)
      ? []
      : lastPage(loaded).pipe(
          Option.map((page) => page.rows),
          Option.getOrElse(Arr.empty)
        );

  return Arr.map(rows, ({ key, name }) => ({
    label: name,
    note: key,
    value: key,
  }));
};

const hasMore = ({
  count,
  rows,
}: Pick<typeof ListSegments.success.Type, "count" | "rows">) =>
  rows.length < Math.min(count, mostRows);

/**
 * What the list of a picker shows for a search. While an answer is on its way, everything stays as it
 * was, and once that `isSlow`, the list says that it loads. After a failure it says why, also while
 * it tries again.
 */
export const menuOf = (
  i18n: Translator,
  loaded: FoundSegments,
  { isSlow, query }: { readonly isSlow: boolean; readonly query: string }
) => {
  const { found } = loaded;
  const answer = pageFor(loaded, query);
  const isFailed = AsyncResult.isFailure(found);
  const isStuck = isSlow || isFailed;
  const shown = isStuck ? answer : lastPage(loaded);
  const problem = isStuck ? unavailableText(i18n, found) : "";

  return {
    hasMore: Option.exists(answer, hasMore),
    isEarly: Option.isNone(answer),
    items: itemsIn(loaded, query),
    none: Option.match(shown, {
      onNone: () => problem,
      onSome: (page) => reasonFor(i18n, page),
    }),
    status: Option.match(shown, {
      onNone: () => problem,
      onSome: (page) => (isFailed ? problem : countIn(i18n, page)),
    }),
  };
};
