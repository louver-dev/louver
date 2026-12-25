import type * as Html from "effect/ui/html/Html";
import type * as View from "effect/ui/View";

import { PageHeading } from "./page-heading.ts";
import type { SizeSchema } from "./page-state/state-frame.ts";

const looks = {
  full: {
    lead: "mt-3.5 mb-6 text-md",
    title: "text-4xl font-bold tracking-[-0.03em]",
  },
  page: { lead: "mt-2 mb-5", title: "text-xl font-bold tracking-[-0.02em]" },
};

/** Fills a page that has nothing to show, and says why and what helps. */
export const Notice = <M, C extends View.Children<M>>(
  html: Html.H<M>,
  options: {
    readonly action: C;
    readonly lead: string;
    readonly size?: typeof SizeSchema.Type | undefined;
    readonly title: string;
  }
) => {
  const look = looks[options.size ?? "full"];

  return html.section.children(
    PageHeading(html).class("text-balance", look.title).children(options.title),
    html.p.class("text-pretty text-soft", look.lead).children(options.lead),
    options.action
  );
};
