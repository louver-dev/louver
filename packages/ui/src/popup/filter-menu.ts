import { cn } from "cn";
import type * as Html from "effect/ui/html/Html";
import * as KitPopover from "effect/ui/kit/Popover";
import type * as View from "effect/ui/View";

import { IconButton, buttonLook } from "#ui/button.ts";
import { CheckList } from "#ui/choices/choices.ts";
import type { Choice } from "#ui/choices/choices.ts";
import { SearchField } from "#ui/fields/search-field.ts";
import { Icon } from "#ui/icon.ts";

/**
 * A button that opens the options of a filter. The caller stores `isOpen`.
 *
 * `picked` says what the filter lets through: `text` where there is room, and only `count` in a
 * container below 1180 px. A second button empties the filter. For a long list pass `search`, and
 * only the `items` that fit it.
 */
export const FilterMenu = <M, S extends View.Content<M> = never>(
  html: Html.H<M>,
  options: {
    readonly clear: { readonly label: string; readonly onPress: M };
    readonly isOpen: boolean;
    readonly items: readonly Choice<S>[];
    /** Two filters in one view need different keys. */
    readonly key: string;
    readonly label: string;
    /** Stands below the options, for example how many more there are. */
    readonly note?: string | undefined;
    /** Runs when the options are gone from the screen. Until then, keep `search` and the `items` as they are. */
    readonly onClosed: M;
    readonly onPick: (value: string) => M;
    readonly onToggle: (isOpen: boolean) => M;
    readonly picked?:
      | { readonly count: string; readonly text: string }
      | undefined;
    readonly search?:
      | {
          readonly label: string;
          /** What to say when no option fits. */
          readonly none: string;
          readonly onUpdate: (value: string) => M;
          readonly value: string;
        }
      | undefined;
  }
) =>
  KitPopover.Popover(html, {
    key: options.key,
    onEmit: {
      RequestedClose: () => options.onToggle(false),
      RequestedOpen: () => options.onToggle(true),
      Settled: ({ open }) => (open ? undefined : options.onClosed),
    },
    props: {
      align: "start",
      open: options.isOpen,
      side: "bottom",
      sideOffset: 6,
    },
    view: (popover) => {
      const { clear, items, label, note, picked, search } = options;

      return html.div.class("relative flex-none").children(
        popover
          .trigger({ element: html.button })
          .class(
            cn(
              buttonLook({}),
              "max-w-60 gap-1 ps-2.75 pe-2 aria-expanded:bg-press",
              picked !== undefined &&
                "border-field bg-press pe-8 font-normal not-aria-disabled:hover:bg-press pointer-coarse:pe-11"
            )
          )
          .attr("title", picked?.text)
          .children(
            label,
            picked === undefined
              ? html.span.class("text-soft").children(Icon(html, "down"))
              : [
                  html.span.class("sr-only").children(", "),
                  html.b
                    .class("truncate font-semibold @max-[1180px]:sr-only")
                    .children(picked.text),
                  html.b
                    .attr("aria-hidden", "true")
                    .class("hidden font-semibold @max-[1180px]:inline")
                    .children(picked.count),
                ]
          ),
        popover.portal(html.div)?.children(
          popover.positioner(html.div).children(
            popover
              .popup(html.div)
              .attr("aria-label", label)
              .class(
                "w-65 origin-(--transform-origin) rounded-lg bg-panel p-1.5 text-ink shadow-lg ring ring-line outline-none forced-colors:border",
                "transition-pop duration-140 ease-out data-ending-style:scale-97 data-ending-style:opacity-0 data-instant:transition-none data-starting-style:scale-97 data-starting-style:opacity-0 motion-reduce:scale-100! motion-reduce:transition-opacity"
              )
              .children(
                search !== undefined &&
                  html.div.class("mb-1.5").children(
                    SearchField(html, {
                      label: search.label,
                      onUpdate: search.onUpdate,
                      value: search.value,
                    })
                  ),
                items.length === 0
                  ? html.p.class("px-2 py-1.5 text-soft").children(search?.none)
                  : CheckList(html, { items, onPick: options.onPick }),
                html.p
                  .class("px-2 pt-1.5 pb-1 text-sm text-soft empty:hidden")
                  .children(note)
              )
          )
        ),
        picked !== undefined &&
          html.div
            .key("clear")
            .class("absolute inset-y-0 end-0")
            .children(
              IconButton(html, {
                icon: "close",
                label: clear.label,
                onPress: clear.onPress,
              }).class("*:[svg]:size-3.75")
            )
      );
    },
  });
