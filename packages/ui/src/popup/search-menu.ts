import * as Arr from "effect/Array";
import * as Fn from "effect/Function";
import * as Predicate from "effect/Predicate";
import type * as Html from "effect/ui/html/Html";
import * as KitCombobox from "effect/ui/kit/Combobox";
import type * as Input from "effect/ui/kit/Input";
import type * as View from "effect/ui/View";

import { Form } from "#ui/fields/form.ts";
import { SearchFrame } from "#ui/fields/search-field.ts";
import type { SearchOptions } from "#ui/fields/search-field.ts";

const nextResult = "\0next";

/**
 * A search that shows its results in a list below the input and leads to the one that a person
 * picks. The caller finds the results and stores `isOpen` and `value`.
 *
 * The arrow keys move through the list, and Enter picks the first result after typing. `none` says
 * that there is no result.
 */
export const SearchMenu = <M, R = never>(
  html: Html.H<M>,
  options: SearchOptions<M> & {
    /** The name of the button that closes the list, for screen readers. */
    readonly closeLabel: string;
    /** The input to draw, for attributes and a ref: `html.input.id("search")`. */
    readonly element?: Input.InputElement<M, R> | undefined;
    readonly groups: readonly {
      readonly items: readonly {
        readonly content: View.Children<M, never>;
        /** The text that a screen reader says for the result. */
        readonly label: string;
        readonly value: string;
      }[];
      /** Stands above the results of the group. */
      readonly label?: string | undefined;
    }[];
    readonly isOpen: boolean;
    readonly none: string;
    /** Runs when the list is gone from the screen. Until then, keep the results as they are. */
    readonly onClosed: M;
    /** Set it while the results still belong to an earlier text. Enter after typing then sends it instead of a pick. */
    readonly onEarlyEnter?: M | undefined;
    /** The list stays open until the caller closes it. */
    readonly onPick: (value: string) => M;
    /** Enter sends it while no result is highlighted, for example because the list is not open yet. The list stays as it is. Enter together with another key, such as Shift, always sends it. */
    readonly onSubmit: M;
    readonly onToggle: (isOpen: boolean) => M;
    readonly onUpdate: (value: string) => M;
  }
) => {
  const { onEarlyEnter } = options;
  const items = Arr.flatMap(options.groups, (group) => group.items);

  const choices =
    onEarlyEnter === undefined || Arr.isReadonlyArrayEmpty(items)
      ? items
      : [{ label: options.value, value: nextResult }, ...items];

  const input: Input.InputElement<M, R> = options.element ?? html.input;

  return KitCombobox.Combobox(html, {
    onEmit: {
      Highlighted: Fn.constUndefined,
      Picked: ({ value }) => {
        if (value === nextResult) {
          return onEarlyEnter;
        }

        return Predicate.isString(value) ? options.onPick(value) : undefined;
      },
      RequestedClose: ({ reason }) =>
        reason === "item-press" || reason === "none"
          ? undefined
          : options.onToggle(false),
      RequestedInputValue: ({ inputValue, reason }) =>
        reason === "item-press" ? undefined : options.onUpdate(inputValue),
      RequestedOpen: () => options.onToggle(true),
      Settled: ({ open }) => (open ? undefined : options.onClosed),
    },
    props: {
      align: "end",
      autoHighlight: true,
      dismissLabel: options.closeLabel,
      filteredItems: choices,
      inputValue: options.value,
      items: choices,
      open: options.isOpen,
      sideOffset: 4,
    },
    view: (combobox) => {
      const Result = ({ content, value }: (typeof items)[number]) =>
        combobox
          .item({
            value,
            element: html.div.attr(
              "data-first",
              value === items[0]?.value ? "" : undefined
            ),
          })
          .class(
            "cursor-pointer rounded-sm px-2 py-1.5 data-highlighted:bg-press pointer-coarse:py-2.5"
          )
          .children(content);

      return Form(html, {
        children: [
          SearchFrame(html, combobox.input(input), options),
          combobox
            .positioner(html.div)
            .class("m-0 overflow-visible border-0 bg-transparent p-0")
            .children(
              combobox
                .popup(html.div)
                .class(
                  "max-h-[min(var(--available-height),32rem)] w-110 max-w-(--available-width) min-w-(--anchor-width) origin-(--transform-origin) overflow-y-auto overscroll-contain rounded-lg bg-panel p-1 text-ink shadow-lg ring ring-line outline-none max-tablet:w-(--anchor-width) forced-colors:border",
                  "transition-opacity duration-100 ease-out data-ending-style:opacity-0 data-starting-style:opacity-0"
                )
                .children(
                  combobox
                    .empty(html.div)
                    .class(
                      "not-empty:px-2 not-empty:py-1.5 text-soft wrap-anywhere"
                    )
                    .children(options.none),
                  combobox
                    .list(html.div)
                    .attr("aria-label", options.label)
                    .class(
                      "outline-none",
                      onEarlyEnter !== undefined &&
                        "[&:not(:has([data-highlighted]))_[data-first]]:bg-press"
                    )
                    .children(
                      Arr.map(options.groups, (group, index) =>
                        group.label === undefined
                          ? html.div
                              .key(`${index}`)
                              .attr("role", "presentation")
                              .children(
                                Arr.map(group.items, (item) => Result(item))
                              )
                          : combobox
                              .group({
                                element: html.div.key(`${index}`),
                                group: group.label,
                              })
                              .children(
                                combobox
                                  .groupLabel({
                                    element: html.div,
                                    group: group.label,
                                  })
                                  .class("px-2 py-1.5 text-sm text-soft")
                                  .children(group.label),
                                Arr.map(group.items, (item) => Result(item))
                              )
                      )
                    )
                )
            ),
        ],
        element: html.form.class("contents"),
        onSubmit: options.onSubmit,
      });
    },
  });
};
