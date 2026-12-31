import { arrangementOf } from "@louver/contracts/flag/list/question";
import { isSearch } from "@louver/contracts/list/search";
import { SelectField } from "@louver/ui/field";
import * as Arr from "effect/Array";
import * as Fn from "effect/Function";
import * as Option from "effect/Option";
import type * as Html from "effect/ui/html/Html";
import type * as View from "effect/ui/View";

import type { FilterBarOptions } from "#dashboard/components/filters/filter-bar.ts";
import { FilterSheet } from "#dashboard/components/filters/filter-sheet.ts";
import type { FilterName } from "#dashboard/domain/filters.ts";
import type { ListSearch } from "#dashboard/domain/list-search.ts";

const orders = [
  { group: "state", sort: ["-", "changed"], value: "group" },
  { group: "auto", sort: ["-", "changed"], value: "changedDown" },
  { group: "auto", sort: ["", "changed"], value: "changed" },
  { group: "auto", sort: ["", "name"], value: "name" },
  { group: "auto", sort: ["-", "name"], value: "nameDown" },
  { group: "auto", sort: ["-", "share"], value: "shareDown" },
  { group: "auto", sort: ["", "share"], value: "share" },
] as const;

const best = { group: "auto", sort: ["", "auto"], value: "best" } as const;

const orderOf = (search: ListSearch) => {
  const { isGrouped, sort } = arrangementOf(search);
  const [direction, column] = sort;

  return isGrouped
    ? Option.some("group" as const)
    : Arr.findFirst([best, ...orders], (order) => {
        const [otherDirection, otherColumn] = order.sort;

        return (
          order.value !== "group" &&
          otherColumn === column &&
          otherDirection === direction
        );
      }).pipe(Option.map(({ value }) => value));
};

/** The filters and the order of the flag list in a sheet, for a phone. */
export const FlagFilterSheet = <M, S extends View.Content<M> = never>(
  html: Html.H<M>,
  options: Pick<
    FilterBarOptions<M, FilterName, S>,
    "facets" | "i18n" | "looks" | "onPick" | "onReset" | "onSearch"
  > & {
    /** How many flags the list shows. */
    readonly count: number;
    readonly isOpen: boolean;
    readonly onArrange: (search: ListSearch) => M;
    readonly onToggle: (isOpen: boolean) => M;
    /** The closed sheet is gone from the screen. */
    readonly onClosed: M;
    readonly search: ListSearch;
  }
) => {
  const {
    count,
    i18n,
    looks,
    onArrange,
    onClosed,
    onSearch,
    search,
    ...sheet
  } = options;

  const order = orderOf(search);
  const [, column] = search.sort;
  const choices = isSearch(search.query) ? [best, ...orders] : orders;

  return FilterSheet(html, {
    ...sheet,
    i18n,
    children: [
      SelectField(html, {
        key: "flag-order",
        items: [
          ...Option.match(order, {
            onNone: () => [
              {
                label: i18n.text(
                  `flags.column.${column === "auto" ? "changed" : column}`
                ),
                value: "",
              },
            ],
            onSome: Fn.constant([]),
          }),
          ...Arr.map(choices, ({ value }) => ({
            label: i18n.text(`flags.sort.${value}`),
            value,
          })),
        ],
        label: i18n.text("flags.sort.label"),
        onPick: (picked) =>
          onArrange({
            ...search,
            ...Arr.findFirst(choices, ({ value }) => value === picked).pipe(
              Option.map(({ group, sort }) => ({ group, sort })),
              Option.getOrElse(() => ({}))
            ),
          }),
        value: Option.getOrElse(order, () => ""),
      }),
    ],
    done:
      count === 0
        ? i18n.text("flags.filter.showNone")
        : i18n.text("flags.filter.show", { count }),
    search: { looks, onClosed, onSearch },
    title: i18n.text("flags.filter.title"),
  });
};
