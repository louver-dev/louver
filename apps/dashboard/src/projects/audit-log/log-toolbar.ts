import { maxFilterValues } from "@louver/contracts/audit-filter";
import type * as Html from "effect/ui/html/Html";

import { FilterBar } from "#dashboard/components/filters/filter-bar.ts";
import type { FilterBarOptions } from "#dashboard/components/filters/filter-bar.ts";
import { ActiveFilters } from "#dashboard/components/filters/filter-sheet.ts";
import type { LogFilter } from "#dashboard/domain/log-search.ts";
import { auditLogTexts } from "#dashboard/texts/areas/audit-log/audit-log-texts.ts";

/** The filters above the log. Says when a filter is full, because it does not take another value then. */
export const LogToolbar = <M>(
  html: Html.H<M>,
  options: FilterBarOptions<M, LogFilter> & { readonly isFull: boolean }
) => {
  const { i18n, isFull } = options;

  return [
    html.div
      .class(
        "top-15 z-3 flex h-(--bar) items-start gap-2 bg-page px-6 pt-1 max-tablet:hidden tablet:[@media(min-height:35.0625rem)]:sticky"
      )
      .children(FilterBar(html, options)),
    ActiveFilters(html, options),
    html.p
      .attr("role", "status")
      .class("px-6 pb-2 empty:hidden max-tablet:px-4")
      .children(
        isFull &&
          auditLogTexts(i18n).text("filter.full", { count: maxFilterValues })
      ),
  ];
};
