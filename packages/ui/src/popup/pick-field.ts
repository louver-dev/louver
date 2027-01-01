import { cn } from "cn";
import * as Arr from "effect/Array";
import * as Fn from "effect/Function";
import * as Component from "effect/ui/Component";
import type * as Html from "effect/ui/html/Html";
import * as HtmlMount from "effect/ui/html/HtmlMount";
import type * as KitButton from "effect/ui/kit/Button";
import * as KitCombobox from "effect/ui/kit/Combobox";
import * as Mount from "effect/ui/Mount";

import { BusyRing } from "#ui/choices/busy-ring.ts";
import { FieldFrame, controlLook } from "#ui/fields/field-frame.ts";
import type { ControlPart, FrameOptions } from "#ui/fields/field-frame.ts";
import { SearchFrame } from "#ui/fields/search-field.ts";
import { Icon } from "#ui/icon.ts";

import { earlyEnter } from "./early-enter.ts";
import { KeepHeight } from "./keep-height.ts";
import { popupContent } from "./popup-content.ts";
import { TitleButton } from "./title-button.ts";
import type { TitleLook } from "./title-button.ts";

export interface PickFieldOptions<M> extends FrameOptions {
  /** The item that is picked and still on its way. A ring turns in its row, and screen readers say the `label`. */
  readonly busy?:
    | { readonly label: string; readonly value: string }
    | undefined;
  /** The name of the button that closes the list, for screen readers. */
  readonly closeLabel: string;
  /** A link below the list, to the page for a new item. */
  readonly create?:
    | { readonly href: string; readonly label: string }
    | undefined;
  /** The button to draw, for a ref, a mount or an event: `html.button.on("blur", …)`. */
  readonly element?: KitButton.ButtonElement<M> | undefined;
  /** The first items load. The open list stays out of sight until then, so it does not move when they arrive. Give it an end if they take long. */
  readonly isArriving?: boolean | undefined;
  readonly isOpen: boolean;
  readonly items: readonly {
    readonly label: string;
    /** Stands behind the label, in soft, or below it if both do not fit into one line. */
    readonly note?: string | undefined;
    readonly value: string;
  }[];
  /** What the list says while it has no item. */
  readonly none: string;
  /** Runs when the list is gone from the screen. Until then, keep the items and the search as they are. */
  readonly onClosed: M;
  /** Set it while the items still belong to an earlier text. Enter after typing then sends it instead of a pick. */
  readonly onEarlyEnter?: M | undefined;
  /** Runs when the person comes near the end of the items. Leave it out if there are no more. */
  readonly onMore?: M | undefined;
  /** The list stays open until the caller closes it. */
  readonly onPick: (value: string) => M;
  readonly onToggle: (isOpen: boolean) => M;
  /** What is picked now, or nothing. The field shows its `note` behind the label. */
  readonly picked?:
    | {
        readonly label: string;
        readonly note?: string | undefined;
        readonly value: string;
      }
    | undefined;
  /** Stands in the field while nothing is picked. */
  readonly placeholder: string;
  readonly search: {
    readonly label: string;
    readonly onUpdate: (value: string) => M;
    readonly value: string;
  };
  /** Stands below the items, for example how many there are. Screen readers say it when it changes. */
  readonly status?: string | undefined;
  /** Draws the button as the title of what stands below it, and not as a field. Hide the label then. */
  readonly title?: TitleLook | undefined;
}

const FieldButton = <M>(
  html: Html.H<M>,
  button: KitButton.ButtonElement<M>,
  { picked, placeholder, size }: PickFieldOptions<M>
) => [
  button
    .class(
      cn(
        controlLook(size),
        "block pe-9 text-start",
        picked === undefined && "text-soft"
      )
    )
    .children(
      html.span
        .class("line-clamp-1 break-all")
        .children(
          picked?.label ?? placeholder,
          picked?.note !== undefined &&
            html.span.class("text-sm text-soft").children(` ${picked.note}`)
        )
    ),
  html.span
    .class(
      "pointer-events-none absolute inset-y-0 end-2.5 grid place-items-center text-soft"
    )
    .children(Icon(html, "down")),
];

const PickMenu = <M>(
  html: Html.H<M>,
  control: ControlPart,
  options: PickFieldOptions<M>
) => {
  const { busy, items, onEarlyEnter, onMore, picked, placeholder, search } =
    options;

  const isEmpty = Arr.isReadonlyArrayEmpty(items);

  const { choices, pick } = earlyEnter({
    items,
    onEarlyEnter,
    onPick: options.onPick,
    typed: search.value,
  });

  return KitCombobox.Combobox(html, {
    onEmit: {
      Highlighted: Fn.constUndefined,
      Picked: ({ reason, value }) =>
        reason === "item-press" ? pick(value) : undefined,
      RequestedClose: ({ reason }) =>
        reason === "item-press" || reason === "none"
          ? undefined
          : options.onToggle(false),
      RequestedInputValue: ({ inputValue, reason }) =>
        reason === "input-change" ? search.onUpdate(inputValue) : undefined,
      RequestedOpen: () => options.onToggle(true),
      Settled: ({ open }) => (open ? undefined : options.onClosed),
    },
    props: {
      placeholder,
      align: "start",
      autoHighlight: true,
      dismissLabel: options.closeLabel,
      filteredItems: choices,
      inputInPopup: true,
      inputValue: search.value,
      items: picked === undefined ? choices : [picked],
      open: options.isOpen,
      sideOffset: 4,
      value: picked?.value,
    },
    view: (combobox) => {
      const Sign = (value: string) => {
        if (value === busy?.value) {
          return BusyRing(html).class("size-3.5");
        }

        return value === picked?.value && Icon(html, "check");
      };

      const Item = ({ label, note, value }: (typeof items)[number]) =>
        combobox
          .item({ value, element: html.div })
          .attr("aria-busy", value === busy?.value ? "true" : undefined)
          .class(
            "flex min-h-8 cursor-pointer items-center gap-2 rounded-sm px-2 py-1 data-highlighted:bg-press pointer-coarse:min-h-11"
          )
          .children(
            html.span
              .class("flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2")
              .children(
                html.span.class("grow wrap-anywhere").children(label),
                note !== undefined &&
                  html.span
                    .class("max-w-full truncate text-sm text-soft")
                    .children(` ${note}`)
              ),
            html.span
              .class("grid size-4 flex-none place-items-center")
              .children(Sign(value))
          );

      return html.div.class("relative").children(
        options.title === undefined
          ? FieldButton(
              html,
              combobox.trigger(control(options.element ?? html.button)),
              options
            )
          : combobox.trigger(
              control(
                TitleButton(html, {
                  ...options.title,
                  element: options.element,
                  label: picked?.label ?? placeholder,
                })
              )
            ),
        combobox
          .positioner(html.div)
          .class("m-0 overflow-visible border-0 bg-transparent p-0")
          .children(
            combobox
              .popup(html.div)
              .attrs({
                "aria-label": options.label,
                "data-arriving": options.isArriving === true ? "" : undefined,
              })
              .class(
                "flex max-h-[min(var(--available-height),26rem)] data-[side=top]:min-h-[min(var(--kept-height,0px),var(--available-height),26rem)] w-(--anchor-width) max-w-(--available-width) min-w-70 origin-(--transform-origin) flex-col gap-1.5 rounded-lg bg-panel p-1.5 text-ink shadow-lg ring ring-line outline-none forced-colors:border",
                "transition-opacity duration-100 ease-out data-ending-style:opacity-0 data-arriving:opacity-0 data-starting-style:opacity-0"
              )
              .onMount(KeepHeight())
              .children(
                popupContent(html, combobox, () => [
                  SearchFrame(
                    html,
                    combobox.input(html.input.attr("form", "")),
                    search
                  ),
                  html.div
                    .attr("tabindex", "-1")
                    .class("min-h-0 overflow-y-auto overscroll-contain")
                    .children(
                      html.div.class("relative").children(
                        combobox
                          .list(html.div)
                          .attr("aria-label", options.label)
                          .class("outline-none")
                          .children(Arr.map(items, (item) => Item(item))),
                        onMore !== undefined &&
                          html.div
                            .key(`more ${items.length} ${search.value}`)
                            .attr("aria-hidden", "true")
                            .class(
                              "pointer-events-none absolute bottom-0 h-64 max-h-full w-px"
                            )
                            .onMount(
                              HtmlMount.OnScreen({}).pipe(
                                Mount.map((isNear) =>
                                  isNear ? onMore : Component.noop
                                )
                              )
                            )
                      )
                    ),
                  combobox
                    .status(html.div)
                    .class(
                      "px-2 pb-1 text-pretty text-soft empty:hidden",
                      !isEmpty && "text-sm"
                    )
                    .children(
                      isEmpty ? options.none : options.status,
                      busy !== undefined &&
                        html.span.class("sr-only").children(` ${busy.label}`)
                    ),
                  options.create !== undefined &&
                    html.div
                      .class("-mx-1.5 border-t border-line px-1.5 pt-1.5")
                      .children(
                        html.a
                          .attr("href", options.create.href)
                          .on("click", options.onToggle(false))
                          .class(
                            "flex min-h-8 items-center gap-2 rounded-sm px-2 py-1 font-medium text-ink no-underline hover:bg-press pointer-coarse:min-h-11"
                          )
                          .children(
                            Icon(html, "plus"),
                            html.span
                              .class("min-w-0 wrap-anywhere")
                              .children(options.create.label)
                          )
                      ),
                ])
              )
          )
      );
    },
  });
};

/**
 * A choice from a long list, with a search in it. It looks like a `SelectField` until it opens. The
 * caller finds the `items` for the text of the `search`, and stores `isOpen` and what is picked.
 *
 * The arrow keys move through the list, Enter picks, and Escape closes it without a change. While no
 * item fits, Enter does nothing, so the typed text stays.
 */
export const PickField = <M>(html: Html.H<M>, options: PickFieldOptions<M>) =>
  FieldFrame(html, options, (control) => PickMenu(html, control, options));
