import { cn } from "cn";
import * as Arr from "effect/Array";
import type * as Html from "effect/ui/html/Html";
import type * as View from "effect/ui/View";

/**
 * Links side by side in one frame, with the current one raised. They scroll sideways where they
 * have too little room. `itemClass` and `listClass` decide how wide and how tall the links are.
 */
export const LinkGroup = <M, C extends View.Children<M>>(
  html: Html.H<M>,
  options: {
    readonly itemClass: string;
    readonly items: readonly {
      readonly children: C;
      readonly href: string;
      readonly isCurrent: boolean;
    }[];
    readonly label: string;
    readonly listClass: string;
  }
) =>
  html.nav
    .attr("aria-label", options.label)
    .class("w-fit max-w-full min-w-0 rounded-md border border-edge bg-sunk")
    .children(
      html.ul
        .class(
          cn("overflow-x-auto overscroll-x-contain p-0.5", options.listClass)
        )
        .children(
          Arr.map(options.items, ({ children, href, isCurrent }) =>
            html.li.key(href).children(
              html.a
                .attrs({ "aria-current": isCurrent ? "true" : undefined, href })
                .class(
                  cn(
                    "flex rounded-sm px-3 text-soft no-underline hover:text-ink focus-visible:-outline-offset-2",
                    options.itemClass,
                    isCurrent &&
                      "bg-panel text-ink shadow-[0_1px_2px_#1914101f] ring ring-line dark:bg-press dark:shadow-none dark:ring-field"
                  )
                )
                .children(children)
            )
          )
        )
    );
