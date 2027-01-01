import * as Option from "effect/Option";
import * as Predicate from "effect/Predicate";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import type * as Html from "effect/ui/html/Html";
import type * as View from "effect/ui/View";

import { ConnectionNotice } from "#dashboard/components/connection-notice.ts";
import { isLongList } from "#dashboard/components/filters/list-search.ts";
import { SectionAround } from "#dashboard/components/list-section.ts";
import type { SectionOptions } from "#dashboard/components/list-section.ts";
import type { AnswerSchema } from "#dashboard/projects/queries/paged/loaded.ts";

import { RetriedSearch } from "./kept-current.ts";

/**
 * `SectionAround` for a list from `pagedRows`. `shown` is what its `read` gives, `result` is its
 * `current` query, and `list` draws the page.
 *
 * It says when the rows can be old, or when a search does not get through, but not when the server
 * refuses the person. After a failure it sends `onRetry` from time to time: then load the list again.
 */
export const PagedSection = <
  M,
  R,
  Page extends { readonly total: number },
  B extends View.Children<M> = [],
>(
  html: Html.H<M>,
  options: SectionOptions<M, B> & {
    /** Shows how long the list is beside the title, also if it is short. */
    readonly isAlwaysCounted?: boolean;
    readonly list: (page: Page) => View.Content<M, R>;
    readonly result: Parameters<typeof RetriedSearch>[1]["results"][number];
    readonly shown: {
      readonly answer: typeof AnswerSchema.Type;
      readonly isOld: boolean;
      readonly page: Page | undefined;
    };
  }
) => {
  const {
    i18n,
    isAlwaysCounted = false,
    list,
    onRetry,
    result,
    shown,
  } = options;

  const page = Option.fromUndefinedOr(shown.page);

  const isRefused = AsyncResult.error(result).pipe(
    Option.exists(Predicate.isTagged("Forbidden"))
  );

  return [
    SectionAround(html, {
      ...options,
      content: Option.map(page, list),
      count: page.pipe(
        Option.map(({ total }) => total),
        Option.filter((total) => isAlwaysCounted || isLongList(total)),
        Option.getOrUndefined
      ),
    }),
    ConnectionNotice(html, {
      i18n,
      isLost: shown.isOld && !isRefused,
      text:
        shown.answer === "failed"
          ? i18n.text("connection.cannotSearch")
          : undefined,
    }),
    RetriedSearch(html, { onRetry, results: [result] }),
  ] as const;
};
