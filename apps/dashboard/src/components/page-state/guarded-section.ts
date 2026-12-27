import { Button } from "@louver/ui/button";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";
import type * as View from "effect/ui/View";

import { Texts } from "../../texts/i18n.ts";
import type { LoadStatusSchema } from "./load.ts";
import { PageState } from "./page-state.ts";

const Events = UiSchema.TaggedEnum({ Retried: {} });
const Message = UiSchema.TaggedEnum({ PressedRetry: {} });

const SectionProblem = Html.component({
  events: Events,
  message: Message,
  model: Schema.Struct({}),
  name: "SectionProblem",
  reads: { i18n: Texts },
}).make({
  init: () => ({}),
  update: { PressedRetry: (state) => state.emit(Events.Retried()) },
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
        Button(html, { onPress: Message.PressedRetry() }).children(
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

/**
 * A guarded section whose data can be missing. Until `section` is there, the page state shows why,
 * and `onRetry` has to load the data again too.
 */
export const LoadedSection = <M, R>(
  html: Html.H<M>,
  section: Option.Option<View.Child<M, R>>,
  options: {
    readonly attempt: number;
    readonly onRetry: M;
    readonly status: typeof LoadStatusSchema.Type;
  }
) =>
  PageState(html, {
    onEmit: { Retried: () => options.onRetry },
    props: { size: "page", status: options.status },
    slots: {
      page: section.pipe(
        Option.map((child) => guardedSection(html, child, options)),
        Option.getOrUndefined
      ),
    },
  });
