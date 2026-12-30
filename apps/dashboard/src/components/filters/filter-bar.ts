import { isMatch } from "@louver/contracts/flag/search";
import { Button } from "@louver/ui/button";
import type { Choice } from "@louver/ui/choices";
import { FilterMenu } from "@louver/ui/filter-menu";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import type * as Html from "effect/ui/html/Html";
import type * as View from "effect/ui/View";

import type { Translator } from "../../texts/i18n.ts";

const manyOptions = 8;
const longText = 20;

/** A filter of a list with its options, for a menu or a sheet. */
export interface Facet<F extends string, S = never> {
  readonly filter: F;
  readonly items: readonly Choice<S>[];
  readonly name: string;
  /** The labels of the options that the person picked. */
  readonly picked: readonly string[];
}

export interface FilterBarOptions<M, F extends string, S = never> {
  readonly facets: readonly Facet<F, S>[];
  readonly i18n: Translator;
  readonly onClear: (filter: F) => M;
  readonly onPick: (filter: F, value: string) => M;
  readonly onReset: M;
  readonly onSearch: (query: string) => M;
  readonly onToggle: (filter: F, isOpen: boolean) => M;
  readonly open: Option.Option<{
    readonly filter: string;
    readonly query: string;
  }>;
}

/** The filters of a list as menus side by side. Which one is `open` is up to the caller. A phone shows a `FilterSheet` instead. */
export const FilterBar = <
  M,
  F extends string,
  S extends View.Content<M> = never,
>(
  html: Html.H<M>,
  options: FilterBarOptions<M, F, S>
) => {
  const { facets, i18n, onClear, onPick, onReset, onSearch, onToggle, open } =
    options;

  const FacetMenu = ({ filter, items, name, picked }: Facet<F, S>) => {
    const text = Arr.join(picked, ", ");
    const opened = Option.filter(open, (menu) => menu.filter === filter);

    const query = Option.match(opened, {
      onNone: () => "",
      onSome: (menu) => menu.query,
    });

    return FilterMenu(html, {
      clear: {
        label: i18n.text("flags.filter.clear", { name }),
        onPress: onClear(filter),
      },
      isOpen: Option.isSome(opened),
      items: Arr.filter(items, ({ label }) => isMatch(label, query)),
      key: filter,
      label: name,
      onPick: (value) => onPick(filter, value),
      onToggle: (isOpen) => onToggle(filter, isOpen),
      picked: Arr.isReadonlyArrayNonEmpty(picked)
        ? {
            count: i18n.number(picked.length),
            text:
              picked.length > 1 && text.length > longText
                ? i18n.text("flags.filter.several", { count: picked.length })
                : text,
          }
        : undefined,
      search:
        items.length > manyOptions
          ? {
              label: i18n.text("flags.filter.search", { name }),
              none: i18n.text("flags.filter.none"),
              onUpdate: onSearch,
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
