import { isMatch } from "@louver/contracts/flag/search";
import { Button } from "@louver/ui/button";
import { Choices } from "@louver/ui/choices";
import { Dialog, DialogActions } from "@louver/ui/dialog";
import { Icon } from "@louver/ui/icon";
import { SearchField } from "@louver/ui/search-field";
import * as Arr from "effect/Array";
import type * as Html from "effect/ui/html/Html";
import type * as View from "effect/ui/View";

import type { Translator } from "#dashboard/texts/i18n.ts";

import type { Facet, FilterBarOptions } from "./filter-bar.ts";

export interface SheetSearch<M, F extends string> extends Pick<
  FilterBarOptions<M, F>,
  "looks" | "onSearch"
> {
  /** The closed sheet is gone from the screen. */
  readonly onClosed: M;
}

interface SheetFacetOptions<M, F extends string> {
  readonly i18n: Translator;
  readonly onPick: (filter: F, value: string) => M;
  readonly search: SheetSearch<M, F> | undefined;
}

const FacetSearch = <M, F extends string>(
  html: Html.H<M>,
  { filter, name }: Facet<F, unknown>,
  { i18n, search }: SheetFacetOptions<M, F>
) =>
  search !== undefined &&
  html.div.class("mb-2").children(
    SearchField(html, {
      label: i18n.text("flags.filter.search", { name }),
      onUpdate: (text) => search.onSearch(filter, text),
      value: search.looks[filter] ?? "",
    })
  );

const itemsFor = <Item extends { readonly label: string }>(
  items: readonly Item[],
  query = ""
) => {
  const fits = isMatch(query);

  return Arr.filter(items, ({ label }) => fits(label));
};

const SheetFacet = <M, F extends string, S extends View.Content<M> = never>(
  html: Html.H<M>,
  facet: Facet<F, S>,
  options: SheetFacetOptions<M, F>
) => {
  const { filter, more, name } = facet;
  const query = options.search?.looks[filter];
  const hasSearch = more !== undefined || query !== undefined;
  const none = more?.none ?? options.i18n.text("flags.filter.none");

  const items = itemsFor(facet.items, query);

  return html.div
    .key(filter)
    .class("grid gap-2")
    .children(
      Choices(html, {
        items,
        children: [hasSearch && FacetSearch(html, facet, options)],
        label: name,
        onPick: (value) => options.onPick(filter, value),
      }),
      hasSearch &&
        html.p
          .class("text-sm text-soft empty:hidden")
          .children(items.length === 0 ? none : more?.note)
    );
};

/** The filters of a list in a sheet, for a phone. The button that opens it says how many filters are active. */
export const FilterSheet = <
  M,
  F extends string,
  S extends View.Content<M> = never,
  C extends View.Children<M> = [],
>(
  html: Html.H<M>,
  options: Pick<FilterBarOptions<M, F, S>, "facets" | "onPick" | "onReset"> & {
    /** Stands below the filters, for example the order of the list. */
    readonly children?: C | undefined;
    /** The text of the button that closes the sheet. */
    readonly done: string;
    readonly i18n: Translator;
    readonly isOpen: boolean;
    readonly onToggle: (isOpen: boolean) => M;
    /** Needed if a filter has `more` options. */
    readonly search?: SheetSearch<M, F> | undefined;
    readonly title: string;
  }
) => {
  const { facets, i18n, onPick, search } = options;

  const active = Arr.filter(facets, ({ picked }) =>
    Arr.isReadonlyArrayNonEmpty(picked)
  ).length;

  return Dialog(html, {
    children: (close) => [
      html.div.class("mt-4 grid gap-4.5").children(
        Arr.map(facets, (facet) =>
          SheetFacet(html, facet, { i18n, onPick, search })
        ),
        options.children
      ),
      DialogActions(html).children(
        Button(html, { onPress: options.onReset }).children(
          i18n.text("flags.filter.reset")
        ),
        Button(html, { element: close, variant: "primary" }).children(
          options.done
        )
      ),
    ],
    isOpen: options.isOpen,
    onClosed: search?.onClosed,
    onToggle: options.onToggle,
    title: options.title,
    trigger: (open) =>
      Button(html, { element: open })
        .class("tablet:hidden", active > 0 && "border-field bg-press")
        .children(
          Icon(html, "filter"),
          html.span
            .class(active > 0 && "sr-only")
            .children(i18n.text("flags.filter.open")),
          active > 0 && [
            html.span
              .class("sr-only")
              .children(
                `, ${i18n.text("flags.filter.active", { count: active })}`
              ),
            html.span.attr("aria-hidden", "true").children(i18n.number(active)),
          ]
        ),
  });
};

/** Says on a phone which filters are active, and takes them back. */
export const ActiveFilters = <M, F extends string, S = never>(
  html: Html.H<M>,
  options: Pick<FilterBarOptions<M, F, S>, "facets" | "i18n" | "onReset">
) => {
  const { facets, i18n, onReset } = options;

  const active = Arr.filter(facets, ({ picked }) =>
    Arr.isReadonlyArrayNonEmpty(picked)
  );

  return (
    Arr.isArrayNonEmpty(active) &&
    html.div.class("flex items-center gap-3 px-4 pb-2 tablet:hidden").children(
      html.p.class("min-w-0 flex-1 text-sm wrap-anywhere text-soft").children(
        Arr.join(
          Arr.map(
            active,
            ({ name, picked }) => `${name}: ${Arr.join(picked, ", ")}`
          ),
          " · "
        )
      ),
      Button(html, { onPress: onReset, variant: "quiet" })
        .class("-me-3")
        .children(i18n.text("flags.filter.reset"))
    )
  );
};
