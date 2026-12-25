import { Button } from "@louver/ui/button";
import { FilterMenu } from "@louver/ui/filter-menu";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import type * as Html from "effect/ui/html/Html";

import { toggled, withoutFilters } from "../../domain/filters.ts";
import type { FilterName } from "../../domain/filters.ts";
import type { ListSearch } from "../../domain/list-search.ts";
import { isMatch } from "../../domain/search.ts";
import type { Translator } from "../../texts/i18n.ts";
import type { facetsOf } from "./facets.ts";

const manyOptions = 8;
const longText = 20;

export interface FilterBarOptions<M> {
  readonly facets: ReturnType<typeof facetsOf<M>>;
  readonly i18n: Translator;
  readonly onArrange: (search: ListSearch) => M;
  /** For a button that disappears after the press. */
  readonly onReset: (search: ListSearch) => M;
  readonly onSearch: (query: string) => M;
  readonly onToggle: (filter: FilterName, isOpen: boolean) => M;
  readonly open: Option.Option<{
    readonly filter: FilterName;
    readonly query: string;
  }>;
  readonly search: ListSearch;
}

/** The filters of the list as menus side by side. Which one is `open` is up to the caller. */
export const FilterBar = <M>(html: Html.H<M>, options: FilterBarOptions<M>) => {
  const { facets, i18n, onArrange, onReset, onSearch, onToggle, open, search } =
    options;

  const FacetMenu = ({
    filter,
    items,
    name,
    picked,
  }: (typeof facets)[number]) => {
    const text = Arr.join(picked, ", ");
    const opened = Option.filter(open, (menu) => menu.filter === filter);

    const query = Option.match(opened, {
      onNone: () => "",
      onSome: (menu) => menu.query,
    });

    return FilterMenu(html, {
      clear: {
        label: i18n.text("flags.filter.clear", { name }),
        onPress: onReset({ ...search, [filter]: withoutFilters[filter] }),
      },
      isOpen: Option.isSome(opened),
      items: Arr.filter(items, ({ label }) => isMatch(label, query)),
      key: filter,
      label: name,
      onPick: (value) => onArrange(toggled(search, filter, value)),
      onToggle: (isOpen) => onToggle(filter, isOpen),
      picked: Arr.isArrayNonEmpty(picked)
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
      Arr.some(facets, ({ picked }) => Arr.isArrayNonEmpty(picked)) &&
        Button(html, {
          onPress: onReset({ ...search, ...withoutFilters }),
          variant: "quiet",
        })
          .class("@max-[900px]/list:hidden")
          .children(i18n.text("flags.filter.reset"))
    );
};
