import { cn } from "cn";
import * as Arr from "effect/Array";
import type * as Html from "effect/ui/html/Html";

/**
 * Links side by side that show the same page for something else, such as another environment.
 * `label` names what they switch. The links scroll sideways where they have too little room.
 */
export const SwitchLinks = <M>(
  html: Html.H<M>,
  options: {
    readonly items: readonly {
      readonly href: string;
      readonly isCurrent: boolean;
      readonly label: string;
    }[];
    readonly label: string;
  }
) =>
  html.nav
    .attr("aria-label", options.label)
    .class("min-w-0 rounded-md border border-edge bg-sunk")
    .children(
      html.ul
        .class(
          "flex overflow-x-auto overscroll-x-contain p-0.5 [scrollbar-width:none]"
        )
        .children(
          Arr.map(options.items, ({ href, isCurrent, label }) =>
            html.li
              .key(href)
              .class("flex-none")
              .children(
                html.a
                  .attrs({
                    "aria-current": isCurrent ? "true" : undefined,
                    href,
                  })
                  .class(
                    cn(
                      "flex min-h-7 items-center rounded-sm px-3 font-semibold whitespace-nowrap text-soft no-underline hover:text-ink focus-visible:-outline-offset-2 pointer-coarse:min-h-10",
                      isCurrent &&
                        "bg-panel text-ink shadow-[0_1px_2px_#1914101f] ring ring-line dark:bg-press dark:shadow-none dark:ring-field"
                    )
                  )
                  .children(label)
              )
          )
        )
    );
