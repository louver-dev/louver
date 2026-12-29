import { Icon } from "@louver/ui/icon";
import type * as Html from "effect/ui/html/Html";
import type * as View from "effect/ui/View";

import { PageHeading } from "./page-heading.ts";

/** A page that belongs to another one. The bar leads `back` to that page, and the title and the `lead` stand above the content. The `actions` are beside them, or below them on a phone. */
export const SubPage = <
  M,
  C extends View.Children<M>,
  A extends View.Children<M> = [],
  L extends View.Children<M> = [],
>(
  html: Html.H<M>,
  options: {
    readonly actions?: A | undefined;
    readonly back: { readonly href: string; readonly label: string };
    readonly children: C;
    readonly lead?: L | undefined;
    readonly title: string;
  }
) => {
  const { actions, back, children, lead = [], title } = options;

  return html.div.children(
    html.div
      .class(
        "sticky top-0 z-1 flex h-15 items-center border-b border-line bg-page px-page max-tablet:static max-tablet:h-12 max-tablet:px-4"
      )
      .children(
        html.a
          .attr("href", back.href)
          .class(
            "-ms-1.5 inline-flex min-h-8 items-center gap-1 rounded-md pe-2 font-semibold text-soft no-underline hover:text-ink pointer-coarse:min-h-11"
          )
          .children(Icon(html, "back"), back.label)
      ),
    html.div
      .class(
        "mx-auto max-w-360 px-6 pt-5 pb-28 max-tablet:px-4 max-tablet:pt-4"
      )
      .children(
        html.div
          .class(
            "grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-6 max-tablet:grid-cols-1"
          )
          .children(
            PageHeading(html)
              .class(
                "min-w-0 text-2xl/8 font-bold tracking-tight text-balance wrap-anywhere hyphens-auto"
              )
              .children(title),
            html.div.class("min-w-0").children(lead),
            actions !== undefined &&
              html.div
                .class(
                  "flex flex-wrap gap-1.5 tablet:col-start-2 tablet:row-span-2 tablet:row-start-1 max-tablet:mt-3"
                )
                .children(actions)
          ),
        children
      )
  );
};
