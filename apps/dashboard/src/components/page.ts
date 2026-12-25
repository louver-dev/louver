import type * as Html from "effect/ui/html/Html";
import type * as View from "effect/ui/View";

import { PageHeading } from "./page-heading.ts";

/** A page beside the navigation: a bar with the title that stays in view, and the content below it. */
export const Page = <M, C extends View.Children<M>>(
  html: Html.H<M>,
  options: { readonly children: C; readonly title: string }
) =>
  html.div.children(
    html.header
      .class(
        "sticky top-0 z-1 flex h-15 items-center border-b border-line bg-page px-6 max-desktop:static max-tablet:px-4"
      )
      .children(
        PageHeading(html)
          .class("truncate text-xl font-bold tracking-[-0.02em]")
          .children(options.title)
      ),
    html.div.class("px-6 pt-5 pb-20 max-tablet:px-4").children(options.children)
  );
