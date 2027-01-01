import * as Fn from "effect/Function";
import type * as Html from "effect/ui/html/Html";
import type * as KitButton from "effect/ui/kit/Button";
import * as KitDrawer from "effect/ui/kit/Drawer";
import type * as View from "effect/ui/View";

/**
 * A panel that slides in from the left over the page, for a menu on a small screen. The caller
 * stores `isOpen`. A press beside it, Escape and a swipe to the left ask to close it.
 *
 * `trigger` gets the part of the button that opens it, and `children` the part of the button that
 * closes it: `IconButton(html, { element: open, icon: "menu", label: "Menu" })`.
 */
export const Drawer = <
  M,
  C extends View.Children<M>,
  T extends View.Content<M>,
>(
  html: Html.H<M>,
  options: {
    readonly children: (close: KitButton.ButtonElement<M>) => C;
    readonly isOpen: boolean;
    readonly label: string;
    readonly onToggle: (isOpen: boolean) => M;
    readonly trigger: (open: KitButton.ButtonElement<M>) => T;
  }
) =>
  KitDrawer.Drawer(html, {
    onEmit: {
      RequestedClose: () => options.onToggle(false),
      RequestedOpen: () => options.onToggle(true),
      Settled: Fn.constUndefined,
      Snapped: Fn.constUndefined,
    },
    props: { open: options.isOpen, swipeDirection: "left" },
    view: (drawer) =>
      html.div.class("contents").children(
        options.trigger(drawer.trigger(html.button)),
        drawer.portal(html.div)?.children(
          drawer
            .backdrop(html.div)
            ?.class(
              "fixed inset-0 bg-scrim transition-opacity duration-260 data-ending-style:opacity-0 data-ending-style:duration-180 data-starting-style:opacity-0"
            ),
          drawer
            .viewport(html.div)
            .class("fixed inset-0")
            .children(
              drawer
                .popup(html.div)
                .attrs({ "aria-label": options.label, "data-drawer": "" })
                .class(
                  "flex h-dvh w-[min(18.75rem,100vw-3.5rem)] translate-x-(--drawer-swipe-movement-x) flex-col rounded-r-2xl bg-rail outline-none",
                  "transition-transform duration-260 ease-drawer data-ending-style:-translate-x-full data-ending-style:duration-180 data-starting-style:-translate-x-full motion-reduce:transition-none"
                )
                .children(options.children(drawer.close(html.button)))
            )
        )
      ),
  });
