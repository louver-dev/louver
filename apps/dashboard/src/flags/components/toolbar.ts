import { isSearch } from "@louver/contracts/list/search";
import { Button } from "@louver/ui/button";
import { Icon } from "@louver/ui/icon";
import * as Command from "effect/ui/Command";
import * as Html from "effect/ui/html/Html";
import * as HtmlCommand from "effect/ui/html/HtmlCommand";
import type * as View from "effect/ui/View";

import { FilterBar } from "#dashboard/components/filters/filter-bar.ts";
import type { FilterBarOptions } from "#dashboard/components/filters/filter-bar.ts";
import { ActiveFilters } from "#dashboard/components/filters/filter-sheet.ts";
import { isFiltered } from "#dashboard/domain/filters.ts";
import type { FilterName } from "#dashboard/domain/filters.ts";
import { regrouped } from "#dashboard/domain/list-search.ts";
import type { ListSearch } from "#dashboard/domain/list-search.ts";

const Count = Html.ref("FlagCount", "p");

/** Moves the focus to the number of flags above the table. */
export const focusCount = HtmlCommand.Focus.make({ ref: Count }).pipe(
  Command.asNoop
);

/** The row above the table: the filters, how many flags there are, the groups and the new flag. */
export const Toolbar = <
  M,
  C extends View.Children<M>,
  S extends View.Content<M> = never,
>(
  html: Html.H<M>,
  options: FilterBarOptions<M, FilterName, S> & {
    /** The search and the filters that the numbers are for. */
    readonly answered: Parameters<typeof isFiltered>[0] &
      Pick<ListSearch, "query">;
    /** The button for a new flag. */
    readonly create: C;
    readonly isGrouped: boolean;
    readonly onArrange: (search: ListSearch) => M;
    readonly search: ListSearch;
    readonly shown: number;
    readonly total: number;
  }
) => {
  const { answered, i18n, isGrouped, onArrange, search, shown, total } =
    options;

  const isPart = isFiltered(answered) || isSearch(answered.query);

  return [
    html.div
      .class(
        "top-15 z-3 flex h-(--bar) items-start gap-2 bg-page px-6 pt-1 max-tablet:items-center max-tablet:px-4 max-tablet:pt-0 tablet:[@media(min-height:35.0625rem)]:sticky"
      )
      .children(
        FilterBar(html, options),
        html.p
          .ref(Count)
          .attrs({ role: "status", tabindex: "-1" })
          .class(
            "me-2 rounded-sm leading-8 whitespace-nowrap text-soft tabular-nums tablet:ms-auto pointer-coarse:leading-11 max-tablet:me-auto"
          )
          .children(
            isPart
              ? i18n.text("flags.countOf", {
                  count: total,
                  shown: i18n.number(shown),
                })
              : i18n.text("flags.count", { count: total })
          ),
        Button(html, {
          onPress: onArrange({ ...search, ...regrouped(search) }),
          variant: "quiet",
        })
          .class(
            "text-soft aria-pressed:border-line aria-pressed:bg-sunk aria-pressed:text-ink max-tablet:hidden @max-[1180px]/list:px-1.75"
          )
          .attrs({
            "aria-pressed": `${isGrouped}`,
            title: i18n.text("flags.group"),
          })
          .children(
            Icon(html, "rows"),
            html.span
              .class("@max-[1180px]/list:sr-only")
              .children(i18n.text("flags.group"))
          ),
        options.create
      ),
    ActiveFilters(html, options),
  ];
};
