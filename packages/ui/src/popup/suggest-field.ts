import * as Arr from "effect/Array";
import * as Fn from "effect/Function";
import * as Predicate from "effect/Predicate";
import type * as Html from "effect/ui/html/Html";
import * as KitCombobox from "effect/ui/kit/Combobox";

import { FieldFrame, controlLook } from "#ui/fields/field-frame.ts";
import type { ControlPart } from "#ui/fields/field-frame.ts";
import type { FieldOptions } from "#ui/fields/field.ts";

import { ListPopup } from "./list-popup.ts";
import { popupContent } from "./popup-content.ts";

export interface SuggestFieldOptions<M, R> extends FieldOptions<M, R> {
  /** The name of the button that closes the list, for screen readers. */
  readonly closeLabel: string;
  readonly isOpen: boolean;
  /** The `value` of an item is different from all others. The list compares the typed text with the `label`, or with `searched` if there is one. The `note` stands behind the label, in soft. */
  readonly items: readonly {
    readonly label: string;
    readonly note?: string | undefined;
    readonly searched?: string | undefined;
    readonly value: string;
  }[];
  /** The name of the list, for screen readers. */
  readonly listLabel: string;
  readonly onPick: (value: string) => M;
  readonly onToggle: (isOpen: boolean) => M;
  /** Says what the person typed, and whether the list is open now: it is if it has something for the text. Store both. */
  readonly onUpdate: (text: string, isOpen: boolean) => M;
  readonly value: string;
}

const filter = KitCombobox.makeComboboxFilter();

const SuggestMenu = <M, R>(
  html: Html.H<M>,
  control: ControlPart,
  options: SuggestFieldOptions<M, R>
) => {
  const { isOpen, items, onPick, onToggle, onUpdate, value } = options;

  const searched = Arr.map(items, (item) => ({
    label: item.searched ?? item.label,
    value: item.value,
  }));

  const shownFor = (text: string) =>
    Arr.some(searched, ({ label }) => label === text)
      ? searched
      : Arr.filter(searched, ({ label }) => filter.contains(label, text));

  const shown = shownFor(value);
  const hasShown = Arr.isReadonlyArrayNonEmpty(shown);

  return KitCombobox.Combobox(html, {
    onEmit: {
      Highlighted: Fn.constUndefined,
      Picked: ({ reason, value: picked }) =>
        reason === "item-press" && Predicate.isString(picked)
          ? onPick(picked)
          : undefined,
      RequestedClose: () => onToggle(false),
      RequestedInputValue: ({ inputValue, reason }) =>
        reason === "input-change"
          ? onUpdate(
              inputValue,
              Arr.isReadonlyArrayNonEmpty(shownFor(inputValue))
            )
          : undefined,
      RequestedOpen: ({ reason }) =>
        hasShown && reason !== "input-change" ? onToggle(true) : undefined,
      Settled: ({ open }) =>
        isOpen && !open && !hasShown ? onToggle(false) : undefined,
    },
    props: {
      align: "start",
      dismissLabel: options.closeLabel,
      filteredItems: shown,
      inputValue: value,
      items: searched,
      open: isOpen && hasShown,
      openOnInputClick: true,
      sideOffset: 4,
    },
    view: (combobox) => {
      const found = new Set(Arr.map(combobox.items, (item) => item.value));

      return html.div.children(
        combobox.input(
          control(
            (options.element ?? html.input).class(controlLook(options.size))
          )
        ),
        ListPopup(html, combobox, {
          children: popupContent(html, combobox, () => [
            combobox
              .list(html.div)
              .attr("aria-label", options.listLabel)
              .class("outline-none")
              .children(
                Arr.map(
                  Arr.filter(items, (item) => found.has(item.value)),
                  ({ label, note, value: one }) =>
                    combobox
                      .item({ element: html.div, value: one })
                      .class(
                        "flex min-h-8 cursor-pointer flex-wrap items-center gap-x-2 rounded-sm px-2 py-1 data-highlighted:bg-press pointer-coarse:min-h-11"
                      )
                      .children(
                        html.span.class("wrap-anywhere").children(label),
                        note !== undefined &&
                          html.span
                            .class("text-sm wrap-anywhere text-soft")
                            .children(` ${note}`)
                      )
                )
              ),
          ]),
          look: "max-h-[min(var(--available-height),20rem)] w-max min-w-(--anchor-width) overflow-y-auto overscroll-contain p-1.5 data-empty:hidden",
        })
      );
    },
  });
};

/**
 * A text input with a list of suggestions. The list shows what has the typed text in it, and the
 * person can also type something else. The caller stores the text and `isOpen`. A list that runs out
 * of suggestions closes, and stays closed when there are some again.
 *
 * A click or the arrow keys open the list, Enter picks the marked suggestion, and Escape closes it.
 */
export const SuggestField = <M, R = never>(
  html: Html.H<M>,
  options: SuggestFieldOptions<M, R>
) =>
  FieldFrame(html, options, (control) => SuggestMenu(html, control, options));
