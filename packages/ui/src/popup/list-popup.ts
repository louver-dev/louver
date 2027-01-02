import type * as Html from "effect/ui/html/Html";
import type * as View from "effect/ui/View";

/** The box with the list of a combobox. It opens over the page and fades in and out. */
export const ListPopup = <M, R, C extends View.Children<M, R>>(
  html: Html.H<M>,
  {
    popup,
    positioner,
  }: {
    readonly popup: View.Part<"div", []>;
    readonly positioner: View.Part<"div", []>;
  },
  {
    children,
    element,
    look,
  }: {
    readonly children: C;
    /** The box to draw, for a mount or an attribute. */
    readonly element?: Html.Element<
      M,
      never,
      Html.EventsOf<"div">,
      HTMLDivElement,
      "div"
    >;
    /** The space inside, the size and how it scrolls. */
    readonly look: string;
  }
) =>
  positioner(html.div)
    .class("m-0 overflow-visible border-0 bg-transparent p-0")
    .children(
      popup(element ?? html.div)
        .class(
          "max-w-(--available-width) origin-(--transform-origin) rounded-lg bg-panel text-ink shadow-lg ring ring-line outline-none forced-colors:border",
          "transition-opacity duration-100 ease-out data-ending-style:opacity-0 data-starting-style:opacity-0",
          look
        )
        .children(children)
    );
