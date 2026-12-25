import { cn } from "cn";
import * as Arr from "effect/Array";
import type * as Html from "effect/ui/html/Html";

/**
 * Links in a row above the part of a page that they switch. The current one has a line below it.
 * `label` names the row, and `count` is a number after the name.
 */
export const TabLinks = <M>(
  html: Html.H<M>,
  options: {
    readonly items: readonly {
      readonly count?: number | undefined;
      readonly href: string;
      readonly isCurrent: boolean;
      readonly label: string;
    }[];
    readonly label: string;
  }
) =>
  html.nav
    .attr("aria-label", options.label)
    .class("border-b border-line")
    .children(
      html.ul
        .class(
          "-mb-px flex gap-5 overflow-x-auto overscroll-x-contain [scrollbar-width:none]"
        )
        .children(
          Arr.map(options.items, ({ count, href, isCurrent, label }) =>
            html.li
              .key(label)
              .class("flex-none")
              .children(
                html.a
                  .attrs({
                    "aria-current": isCurrent ? "true" : undefined,
                    href,
                  })
                  .class(
                    cn(
                      "flex min-h-10 items-center gap-1.5 border-b-2 border-transparent font-semibold text-soft no-underline hover:text-ink focus-visible:-outline-offset-2 pointer-coarse:min-h-11",
                      isCurrent && "border-ink text-ink"
                    )
                  )
                  .children(
                    label,
                    count !== undefined &&
                      html.span
                        .class("font-normal text-soft tabular-nums")
                        .children(` ${count}`)
                  )
              )
          )
        )
    );
