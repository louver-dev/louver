import { Button } from "@louver/ui/button";
import { Choices } from "@louver/ui/choices";
import { Dialog, DialogActions } from "@louver/ui/dialog";
import { Icon } from "@louver/ui/icon";
import * as Arr from "effect/Array";
import type * as Html from "effect/ui/html/Html";
import type * as View from "effect/ui/View";

import type { Translator } from "../../texts/i18n.ts";
import type { FilterBarOptions } from "./filter-bar.ts";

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
    readonly title: string;
  }
) => {
  const { facets, i18n, onPick } = options;

  const active = Arr.filter(facets, ({ picked }) =>
    Arr.isReadonlyArrayNonEmpty(picked)
  ).length;

  return Dialog(html, {
    children: (close) => [
      html.div.class("mt-4 grid gap-4.5").children(
        Arr.map(facets, ({ filter, items, name }) =>
          Choices(html, {
            items,
            label: name,
            onPick: (value) => onPick(filter, value),
          }).key(filter)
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
