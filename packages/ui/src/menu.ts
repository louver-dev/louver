import * as Arr from "effect/Array";
import * as Fn from "effect/Function";
import * as Option from "effect/Option";
import type * as Html from "effect/ui/html/Html";
import * as KitMenu from "effect/ui/kit/Menu";
import type * as View from "effect/ui/View";

import { Icon } from "./icon.ts";
import type { IconName } from "./icon.ts";

export interface MenuItem<V extends string> {
  /** The address of an item that leads to a page. */
  readonly href?: string | undefined;
  readonly icon: IconName;
  readonly label: string;
  /** Draws a line above the item. */
  readonly separated?: boolean | undefined;
  readonly value: V;
}

const itemLook =
  "flex min-h-8.5 w-full cursor-pointer items-center gap-2.5 rounded-md px-2.5 font-medium text-ink no-underline outline-none select-none data-highlighted:bg-press data-highlighted:outline-hidden pointer-coarse:min-h-11";

/**
 * A button that opens a list of actions and links. The caller stores `isOpen`.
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
    readonly heading?: C | undefined;
    readonly isOpen: boolean;
    readonly items: readonly MenuItem<V>[];
    readonly key?: string | undefined;
    readonly onPick: (value: V) => M | undefined;
    readonly onToggle: (isOpen: boolean) => M;
    readonly side?: "bottom" | "top" | undefined;
    readonly trigger: KitMenu.MenuTriggerElement<M, R>;
  }
) =>
  KitMenu.Menu(html, {
    key: options.key,
    onEmit: {
      Highlighted: Fn.constUndefined,
      Picked: ({ value }) =>
        Fn.pipe(
          options.items,
          Arr.findFirst((item) => item.value === value),
          Option.map((item) => options.onPick(item.value)),
          Option.getOrUndefined
        ),
      RequestedClose: () => options.onToggle(false),
      RequestedOpen: () => options.onToggle(true),
      RequestedQuery: Fn.constUndefined,
      Settled: Fn.constUndefined,
    },
    props: {
      align: "start",
      items: options.items,
      open: options.isOpen,
      side: options.side ?? "bottom",
      sideOffset: 6,
    },
    view: (menu) =>
      html.div.class("contents").children(
        menu.trigger({ element: options.trigger }),
        menu
          .positioner(html.div)
          .class("m-0 overflow-visible border-0 bg-transparent p-0")
          .children(
            menu
              .popup(html.div)
              .class(
                "min-w-[max(var(--anchor-width),13rem)] origin-(--transform-origin) rounded-lg bg-panel p-1.5 text-ink shadow-lg ring ring-line outline-none forced-colors:border",
                "transition-[opacity,transform] duration-140 ease-out data-ending-style:scale-97 data-ending-style:opacity-0 data-instant:transition-none data-starting-style:scale-97 data-starting-style:opacity-0 motion-reduce:scale-100! motion-reduce:transition-opacity"
              )
              .children(
                options.heading,
                Arr.flatMap(
                  options.items,
                  ({ href, icon, label, separated, value }) => [
                    separated === true &&
                      menu
                        .separator(html.div.key(`${value}-line`))
                        .class("my-1.5 border-t border-line"),
                    href === undefined
                      ? menu
                          .item({ element: html.div, value })
                          .class(itemLook)
                          .children(Icon(html, icon), label)
                      : menu
                          .linkItem({
                            closeOnClick: true,
                            element: html.a,
                            value,
                          })
                          .attr("href", href)
                          .class(itemLook)
                          .children(Icon(html, icon), label),
                  ]
                )
              )
          )
      ),
  });
