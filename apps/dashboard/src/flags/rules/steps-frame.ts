import { Panel } from "@louver/ui/panel";
import type * as Html from "effect/ui/html/Html";
import type * as View from "effect/ui/View";

import type { Translator } from "#dashboard/texts/i18n.ts";

import { stepColumns } from "./step.ts";

/** The panel around a list of `Step`: what the list is about, the names of its columns, the rows, and what stands below them. */
export const StepsFrame = <
  M,
  S extends View.Children<M>,
  R extends View.Children<M>,
  F extends View.Children<M>,
>(
  html: Html.H<M>,
  options: {
    readonly foot: F;
    /** The name of the column with what people get. */
    readonly gets: string;
    readonly i18n: Translator;
    /** The name of the panel for screen readers. */
    readonly label: string;
    readonly lead: View.Input<M>;
    readonly rows: R;
    /** Stands before the title, such as a switch. */
    readonly sign: S;
    readonly title: string;
  }
) => {
  const { foot, gets, i18n, label, lead, rows, sign, title } = options;

  return html.section.attr("aria-label", label).children(
    Panel(html)
      .class(
        "@container/rules [&>:is(ol,ul):last-child>li:last-child]:border-b-0"
      )
      .children(
        html.div
          .class("flex items-start gap-3 px-4 py-3.5")
          .children(
            sign,
            html.div.children(
              html.h2.class("font-bold").children(title),
              html.p.class("text-pretty text-soft").children(lead)
            )
          ),
        html.div
          .attr("aria-hidden", "true")
          .class(
            stepColumns,
            "border-y border-line bg-sunk py-2 text-sm text-soft"
          )
          .children(
            html.span.class("col-start-2").children(i18n.text("rules.who")),
            html.span.class("ps-7 @max-2xl/rules:hidden").children(gets)
          ),
        rows,
        foot
      )
  );
};
