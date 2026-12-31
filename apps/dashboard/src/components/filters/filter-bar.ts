import { isMatch } from "@louver/contracts/list/search";
import { Button } from "@louver/ui/button";
import type { Choice } from "@louver/ui/choices";
import { FilterMenu } from "@louver/ui/filter-menu";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import type * as Html from "effect/ui/html/Html";
import type * as View from "effect/ui/View";

import type { Translator } from "#dashboard/texts/i18n.ts";

const manyOptions = 8;
const longText = 20;

/** A filter of a list with its options, for a menu or a sheet. */
export interface Facet<F extends string, S = never> {
  readonly filter: F;
  readonly items: readonly Choice<S>[];
  /** For a filter whose `items` can be without some of its options, because the page still loads them or searches for them. */
  readonly more?:
    | {
        /** What to say when no option fits the search. */
        readonly none: string;
        /** How many options are missing, or why they are. */
        readonly note?: string | undefined;
      }
    | undefined;
  readonly name: string;
  /** The labels of the options that the person picked. */
  readonly picked: readonly string[];
}

export interface FilterBarOptions<M, F extends string, S = never> {
  readonly facets: readonly Facet<F, S>[];
  readonly i18n: Translator;
  /** What the person looks for in a filter. */
  readonly looks: Readonly<Record<string, string>>;
  readonly onClear: (filter: F) => M;
  /** The menu of this filter is gone from the screen. */
  readonly onClosed: (filter: F) => M;
  readonly onPick: (filter: F, value: string) => M;
  readonly onReset: M;
  readonly onSearch: (filter: F, query: string) => M;
  readonly onToggle: (filter: F, isOpen: boolean) => M;
  /** The filter whose menu is open. */
  readonly open: Option.Option<string>;
}

const pickedText = (picked: readonly string[], i18n: Translator) => {
  const text = Arr.join(picked, ", ");
  const isLong = picked.length > 1 && text.length > longText;

  return Arr.isReadonlyArrayNonEmpty(picked)
    ? {
        count: i18n.number(picked.length),
        text: isLong
          ? i18n.text("flags.filter.several", { count: picked.length })
          : text,
      }
    : undefined;
};

/** The filters of a list as menus side by side. Which one is `open` is up to the caller. A phone shows a `FilterSheet` instead. */
export const FilterBar = <
  M,
  F extends string,
  S extends View.Content<M> = never,
>(
  html: Html.H<M>,
  options: FilterBarOptions<M, F, S>
) => {
  const { facets, i18n, looks, onClear, onClosed, onPick, onReset } = options;
  const { onSearch, onToggle, open } = options;

  const FacetMenu = ({ filter, items, more, name, picked }: Facet<F, S>) => {
    const query = looks[filter] ?? "";
    const fits = isMatch(query);

    return FilterMenu(html, {
      clear: {
        label: i18n.text("flags.filter.clear", { name }),
        onPress: onClear(filter),
      },
      isOpen: Option.contains(open, filter),
      items: Arr.filter(items, ({ label }) => fits(label)),
      key: filter,
      label: name,
      note: more?.note,
      onClosed: onClosed(filter),
      onPick: (value) => onPick(filter, value),
      onToggle: (isOpen) => onToggle(filter, isOpen),
      picked: pickedText(picked, i18n),
      search:
        items.length > manyOptions || more !== undefined || query !== ""
          ? {
              label: i18n.text("flags.filter.search", { name }),
              none: more?.none ?? i18n.text("flags.filter.none"),
              onUpdate: (typed) => onSearch(filter, typed),
              value: query,
            }
          : undefined,
    });
  };

  return html.div
    .attrs({ "aria-label": i18n.text("flags.filter.open"), role: "group" })
    .class("flex min-w-0 gap-2 max-tablet:hidden")
    .children(
      Arr.map(facets, (facet) => FacetMenu(facet)),
      Arr.some(facets, ({ picked }) => Arr.isReadonlyArrayNonEmpty(picked)) &&
        Button(html, { onPress: onReset, variant: "quiet" })
          .class("@max-[900px]/list:hidden")
          .children(i18n.text("flags.filter.reset"))
    );
};
