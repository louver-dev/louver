import { Icon } from "@louver/ui/icon";
import type * as Html from "effect/ui/html/Html";
import type * as View from "effect/ui/View";

import { PageHeading } from "./page-heading.ts";

/**
 * A page beside the navigation: a bar with the title that stays in view, and the content below it.
 *
 * `bar` stands after the title. On a phone it takes the place of the title, which only screen
 * readers still read, and `search` has a row of its own above it. With `isFlush` the content reaches both edges and sets its own distances.
 */
export const Page = <
  M,
  C extends View.Children<M>,
  B extends View.Children<M> = [],
  S extends View.Children<M> = [],
>(
  html: Html.H<M>,
  options: {
    readonly bar?: B | undefined;
    readonly children: C;
    readonly isFlush?: boolean | undefined;
    /** Stands at the end of the bar. */
    readonly search?: S | undefined;
    readonly title: string;
  }
) => {
  const { bar, children, isFlush = false, search, title } = options;
  const hasBar = bar !== undefined;

  return html.div
    .class("group/page", hasBar && "max-tablet:flex max-tablet:flex-col")
    .children(
      html.header
        .class(
          "sticky top-0 z-1 flex h-15 items-center gap-5 border-b border-line bg-page px-[max(1.5rem,calc((100%-90rem)/2+1.5rem))] max-tablet:px-4",
          hasBar ? "max-tablet:contents" : "max-tablet:static",
          isFlush && "tablet:border-transparent"
        )
        .children(
          PageHeading(html)
            .class(
              "truncate text-xl font-bold tracking-[-0.02em]",
              hasBar && "flex-none max-tablet:sr-only",
              search === undefined && "tablet:pe-90"
            )
            .children(title),
          hasBar &&
            html.div
              .class(
                "flex min-w-0 items-center gap-2 max-tablet:sticky max-tablet:top-0 max-tablet:z-1 max-tablet:h-15 max-tablet:justify-between max-tablet:border-b max-tablet:border-line max-tablet:bg-page max-tablet:px-4"
              )
              .children(bar),
          search !== undefined &&
            html.div
              .class(
                "ms-auto max-w-85 min-w-45 flex-1 max-tablet:-order-1 max-tablet:ms-0 max-tablet:flex-none max-tablet:max-w-none max-tablet:border-b max-tablet:border-line max-tablet:bg-rail max-tablet:px-4 max-tablet:pb-3"
              )
              .children(search)
        ),
      html.div
        .class(isFlush ? "pb-20" : "px-6 pt-5 pb-20 max-tablet:px-4")
        .children(children)
    );
};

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
        "sticky top-0 z-1 flex h-15 items-center border-b border-line bg-page px-[max(1.5rem,calc((100%-90rem)/2+1.5rem))] max-tablet:static max-tablet:h-12 max-tablet:px-4"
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
                "min-w-0 text-[1.625rem]/8 font-bold tracking-[-0.03em] text-balance wrap-anywhere hyphens-auto"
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
