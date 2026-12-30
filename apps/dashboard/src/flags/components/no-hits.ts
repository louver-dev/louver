import { isSearch } from "@louver/contracts/flag/search";
import { Button } from "@louver/ui/button";
import type * as Html from "effect/ui/html/Html";
import type * as View from "effect/ui/View";

import { Page } from "../../components/page.ts";
import { Empty } from "../../components/placeholder/empty.ts";
import { withoutFilters } from "../../domain/filters.ts";
import type { ListSearch } from "../../domain/list-search.ts";
import type { Translator } from "../../texts/i18n.ts";

export interface NoHitsOptions<M> {
  /** How many flags fit the search, but not the filters. */
  readonly beyond: number;
  readonly environmentName: string;
  readonly i18n: Translator;
  readonly onReset: (search: ListSearch) => M;
  /** The text that the server searched for. */
  readonly query: string;
  readonly search: ListSearch;
}

/** Takes the place of the table when no flag fits, and offers the way back that helps. */
export const NoHits = <M>(html: Html.H<M>, options: NoHitsOptions<M>) => {
  const { beyond, environmentName, i18n, onReset, query, search } = options;
  const helpsSearch = beyond === 0 && isSearch(query);

  const lead = helpsSearch
    ? i18n.text("flags.noHits.search", { query })
    : i18n.text("flags.noHits.filters", { environment: environmentName });

  return Empty(html, {
    action: [
      Button(html, {
        onPress: onReset({
          ...search,
          ...(helpsSearch ? { query: "" } : withoutFilters),
        }),
      }).children(
        i18n.text(
          helpsSearch ? "flags.searchClear" : "flags.noHits.clearFilters"
        )
      ),
    ],
    lead:
      beyond > 0
        ? i18n.text("flags.noHits.beyond", { count: beyond, query })
        : lead,
    title: i18n.text("flags.noHits.title"),
  });
};

/** Says below the table how many more flags fit the search without the filters. */
export const BeyondFilters = <M>(
  html: Html.H<M>,
  options: Pick<
    NoHitsOptions<M>,
    "beyond" | "i18n" | "onReset" | "query" | "search"
  >
) => {
  const { beyond, i18n, onReset, query, search } = options;

  return html.p.class("px-6 py-3.5 max-tablet:px-4").children(
    i18n.text("flags.beyond", { count: beyond, query }),
    " ",
    html.button
      .attr("type", "button")
      .class(
        "font-semibold underline underline-offset-2 pointer-coarse:min-h-11"
      )
      .on("click", onReset({ ...search, ...withoutFilters }))
      .children(i18n.text("flags.noHits.clearFilters"))
  );
};

/** The page for a project without a flag. `create` is the button for the first one. */
export const NoFlags = <M, C extends View.Children<M>>(
  html: Html.H<M>,
  options: { readonly create: C; readonly i18n: Translator }
) => {
  const { create, i18n } = options;

  return Page(html, {
    children: [
      Empty(html, {
        action: create,
        lead: i18n.text("flags.none.lead"),
        title: i18n.text("flags.none.title"),
      }),
    ],
    title: i18n.text("flags.title"),
  });
};
