import { Button } from "@louver/ui/button";
import { Choices } from "@louver/ui/choices";
import { Dialog, DialogActions } from "@louver/ui/dialog";
import { SelectField } from "@louver/ui/field";
import { Icon } from "@louver/ui/icon";
import * as Arr from "effect/Array";
import * as Fn from "effect/Function";
import * as Option from "effect/Option";
import type * as Html from "effect/ui/html/Html";

import { toggled, withoutFilters } from "../../domain/filters.ts";
import { arrangementOf } from "../../domain/list-search.ts";
import type { ListSearch } from "../../domain/list-search.ts";
import { isSearch } from "../../domain/search.ts";
import type { Translator } from "../../texts/i18n.ts";
import type { facetsOf } from "./facets.ts";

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

/** The filters and the order of the list in a sheet, for a phone. The button that opens it says how many filters leave flags out. */
export const FilterSheet = <M>(
  html: Html.H<M>,
  options: {
    /** How many flags the list shows. */
    readonly count: number;
    readonly facets: ReturnType<typeof facetsOf<M>>;
    readonly i18n: Translator;
    readonly isOpen: boolean;
    readonly onArrange: (search: ListSearch) => M;
    readonly onToggle: (isOpen: boolean) => M;
    readonly search: ListSearch;
  }
) => {
  const { count, facets, i18n, isOpen, onArrange, onToggle, search } = options;
  const order = orderOf(search);
  const [, column] = search.sort;

  const active = Arr.filter(facets, ({ picked }) =>
    Arr.isArrayNonEmpty(picked)
  ).length;

  const choices = isSearch(search.query) ? [best, ...orders] : orders;

  return Dialog(html, {
    isOpen,
    onToggle,
    children: (close) => [
      html.div.class("mt-4 grid gap-4.5").children(
        Arr.map(facets, ({ filter, items, name }) =>
          Choices(html, {
            items,
            label: name,
            onPick: (value) => onArrange(toggled(search, filter, value)),
          }).key(filter)
        ),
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
        })
      ),
      DialogActions(html).children(
        Button(html, {
          onPress: onArrange({ ...search, ...withoutFilters }),
        }).children(i18n.text("flags.filter.reset")),
        Button(html, { element: close, variant: "primary" }).children(
          count === 0
            ? i18n.text("flags.filter.showNone")
            : i18n.text("flags.filter.show", { count })
        )
      ),
    ],
    title: i18n.text("flags.filter.title"),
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
