import { Button } from "@louver/ui/button";
import * as Schema from "effect/Schema";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";
import type * as View from "effect/ui/View";

import { Texts } from "../../texts/i18n.ts";

const Retried = UiSchema.TaggedEnum({ Retried: {} });

const SectionProblem = Html.component({
  events: Retried,
  message: Retried,
  model: Schema.Struct({}),
  name: "SectionProblem",
  reads: { i18n: Texts },
}).make({
  init: () => ({}),
  update: { Retried: (state) => state.emit(Retried.Retried()) },
  view: (html) => {
    const { i18n } = html.reads;

    return html.div
      .class(
        "my-4 flex flex-wrap items-center gap-3 rounded-lg border border-line bg-panel p-4"
      )
      .children(
        html.p
          .attr("role", "alert")
          .class("text-pretty")
          .children(i18n.text("unavailable.unknown")),
        Button(html, { onPress: Retried.Retried() }).children(
          i18n.text("unavailable.retry")
        )
      );
  },
});

/**
 * Keeps an error of `section` in its own place, so that the rest of the page still works. There,
 * the person reads that something went wrong and can try again. Count `attempt` up on `onRetry`,
 * which builds the section again.
 */
export const guardedSection = <M, R>(
  html: Html.H<M>,
  section: View.Child<M, R>,
  options: { readonly attempt: number; readonly onRetry: M }
) =>
  ({
    ...section,
    fallback: () =>
      SectionProblem(html, { onEmit: { Retried: () => options.onRetry } }),
    key: `${section.key}#${options.attempt}`,
  }) satisfies View.Child<M, R>;
