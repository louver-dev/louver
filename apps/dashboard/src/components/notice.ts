import type * as Html from "effect/ui/html/Html";
import type * as View from "effect/ui/View";

import { PageHeading } from "./page-heading.ts";

/** Fills a page that has nothing to show, and says why and what helps. */
export const Notice = <M, C extends View.Children<M>>(
  html: Html.H<M>,
  options: {
    readonly action: C;
    readonly lead: string;
    readonly title: string;
  }
) =>
  html.section.children(
    PageHeading(html)
      .class("text-4xl font-bold tracking-[-0.03em] text-balance")
      .children(options.title),
    html.p
      .class("mt-3.5 mb-6 text-md text-pretty text-soft")
      .children(options.lead),
    options.action
  );
