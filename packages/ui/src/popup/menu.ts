import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Fn from "effect/Function";
import * as Stream from "effect/Stream";
import type * as Html from "effect/ui/html/Html";
import * as KitMenu from "effect/ui/kit/Menu";
import * as Mount from "effect/ui/Mount";
import type * as View from "effect/ui/View";

import { pickFrom } from "#ui/choices/pick-from.ts";
import { Icon } from "#ui/icon.ts";
import type { IconName } from "#ui/icon.ts";

export interface MenuItem<V extends string> {
  /** The address of an item that leads to a page. */
  readonly href?: string | undefined;
  /** If only some items have an icon, the labels still line up. */
  readonly icon?: IconName | undefined;
  /** Marks the one that is in use with a check mark, for screen readers too. */
  readonly isCurrent?: boolean | undefined;
  /** Marks an action that takes something away for good. */
  readonly isDanger?: boolean | undefined;
  readonly label: string;
  /** Draws a line above the item. */
  readonly separated?: boolean | undefined;
  readonly value: V;
}

const signOf = <V extends string>({ icon, isCurrent }: MenuItem<V>) =>
  isCurrent === true ? "check" : icon;

const CountPressOnce = Mount.makeStream(
  "CountPressOnce",
  {},
  (menu: HTMLElement) =>
    Effect.acquireRelease(
      Effect.sync(() => {
        const listening = new AbortController();

        menu.ownerDocument.defaultView?.addEventListener(
          "mousedown",
          (event) => {
            const isFromMouse = event.detail > 0;

            if (!isFromMouse && event.composedPath().includes(menu)) {
              event.stopImmediatePropagation();
            }
          },
          { capture: true, signal: listening.signal }
        );

        return listening;
      }),
      (listening) =>
        Effect.sync(() => {
          listening.abort();
        })
    ).pipe(Effect.andThen(Effect.never), Effect.scoped, Stream.fromEffectDrain)
);

const itemLook =
  "flex min-h-8.5 w-full cursor-pointer items-center gap-2.5 rounded-md px-2.5 font-medium no-underline outline-none select-none data-highlighted:bg-press data-highlighted:outline-hidden pointer-coarse:min-h-11";

/**
 * A button that opens a list of actions and links. The caller stores `isOpen`. The list is only in the
 * page while a person can see it.
 * A press of VoiceOver in Safari counts once, although Safari sends it as a mouse and as a key.
 *
 * `trigger` is the button with its look and its content, and `heading` stands above the items.
 * A pick closes the menu and sends `onPick`. The browser also follows the `href` of the item.
 */
export const Menu = <
  M,
  V extends string,
  R = never,
  C extends View.Children<M> = [],
>(
  html: Html.H<M>,
  options: {
    /** The edge of the trigger that the menu lines up with. */
    readonly align?: "end" | "start" | undefined;
    readonly heading?: C | undefined;
    readonly isOpen: boolean;
    readonly items: readonly MenuItem<V>[];
    readonly key?: string | undefined;
    readonly onPick: (value: V) => M | undefined;
    readonly onToggle: (isOpen: boolean) => M;
    readonly side?: "bottom" | "top" | undefined;
    readonly trigger: KitMenu.MenuTriggerElement<M, R>;
  }
) => {
  const hasSigns = Arr.some(
    options.items,
    (item) => signOf(item) !== undefined
  );

  const signPlace = (sign: IconName | undefined) =>
    sign === undefined
      ? html.span.class("size-4.5 flex-none")
      : Icon(html, sign);

  const frame = html.div.class("contents").onMount(CountPressOnce());

  return KitMenu.Menu(html, {
    key: options.key,
    onEmit: {
      Highlighted: Fn.constUndefined,
      Picked: ({ value }) => pickFrom(options.items, options.onPick)(value),
      RequestedClose: () => options.onToggle(false),
      RequestedOpen: () => options.onToggle(true),
      RequestedQuery: Fn.constUndefined,
      Settled: Fn.constUndefined,
    },
    props: {
      align: options.align ?? "start",
      items: options.items,
      open: options.isOpen,
      side: options.side ?? "bottom",
      sideOffset: 6,
    },
    view: (menu) =>
      frame.children(
        menu.trigger({ element: options.trigger }),
        menu.mounted &&
          menu
            .positioner(html.div)
            .class("m-0 overflow-visible border-0 bg-transparent p-0")
            .children(
              menu
                .popup(html.div)
                .class(
                  "max-h-(--available-height) max-w-(--available-width) min-w-[max(var(--anchor-width),13rem)] origin-(--transform-origin) overflow-y-auto overscroll-contain rounded-lg bg-panel p-1.5 text-ink shadow-lg ring ring-line outline-none forced-colors:border",
                  "transition-pop duration-140 ease-out data-ending-style:scale-97 data-ending-style:opacity-0 data-instant:transition-none data-starting-style:scale-97 data-starting-style:opacity-0 motion-reduce:scale-100! motion-reduce:transition-opacity"
                )
                .children(
                  options.heading,
                  Arr.flatMap(options.items, (item) => {
                    const {
                      href,
                      isCurrent,
                      isDanger,
                      label,
                      separated,
                      value,
                    } = item;

                    const element =
                      href === undefined
                        ? menu.item({ element: html.div, value })
                        : menu
                            .linkItem({
                              closeOnClick: true,
                              element: html.a,
                              value,
                            })
                            .attr("href", href);

                    return [
                      separated === true &&
                        menu
                          .separator(html.div.key(`${value}-line`))
                          .class("my-1.5 border-t border-line"),
                      element
                        .attr(
                          "aria-current",
                          isCurrent === true ? "true" : undefined
                        )
                        .class(
                          itemLook,
                          isDanger === true ? "text-danger" : "text-ink"
                        )
                        .children(
                          hasSigns && signPlace(signOf(item)),
                          html.span
                            .class("min-w-0 wrap-anywhere")
                            .children(label)
                        ),
                    ];
                  })
                )
            )
      ),
  });
};
