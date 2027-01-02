import * as Option from "effect/Option";
import * as Predicate from "effect/Predicate";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import type * as Html from "effect/ui/html/Html";
import type * as View from "effect/ui/View";

import { ConnectionNotice } from "#dashboard/components/connection-notice.ts";
import { SectionAround } from "#dashboard/components/list-section.ts";
import type { SectionOptions } from "#dashboard/components/list-section.ts";
import type { AnswerSchema } from "#dashboard/projects/queries/paged/loaded.ts";

import { KeptCurrent, RetriedSearch } from "./kept-current.ts";

/**
 * `SectionAround` for a list from `pagedRows`. `shown` is what its `read` gives, `result` is its
 * `current` query, and `list` draws the page. If the list has something, the title says how much.
 *
 * It says when the rows can be old, or when a search does not get through, but not when the server
 * refuses the person. After a failure it sends `onRetry` from time to time: then load the list again. With
 * `watched` it sends `onOutdated` after each change of the project: then also forget the answers to all
 * other searches, because they are old too.
 */
export const PagedSection = <
  M,
  R,
  Page extends { readonly total: number },
  B extends View.Children<M> = [],
>(
  html: Html.H<M>,
  options: SectionOptions<M, B> & {
    readonly list: (page: Page) => View.Content<M, R>;
    readonly result: Parameters<typeof RetriedSearch>[1]["results"][number];
    /** For a list of a project that changes with it: what `KeptCurrent` needs. */
    readonly watched?: Pick<
      Parameters<typeof KeptCurrent>[1],
      "newest" | "shown"
    > & { readonly onOutdated: M };
    readonly shown: {
      readonly answer: typeof AnswerSchema.Type;
      readonly isOld: boolean;
      readonly page: Page | undefined;
    };
  }
) => {
  const { i18n, list, onRetry, result, shown, watched } = options;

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
        Option.filter((total) => total > 0),
        Option.getOrUndefined
      ),
      isEmpty: page.pipe(
        Option.map(({ total }) => total === 0),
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
    watched === undefined
      ? RetriedSearch(html, { onRetry, results: [result] })
      : KeptCurrent(html, { ...watched, onFailed: onRetry }),
  ] as const;
};
