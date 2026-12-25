import { Button } from "@louver/ui/button";
import type * as Html from "effect/ui/html/Html";
import type * as Renderer from "effect/ui/Renderer";
import type * as View from "effect/ui/View";

import type { Translator } from "../../i18n.ts";

const failure = <M>(
  html: Html.H<M>,
  options: {
    readonly i18n: Translator;
    readonly isLoading: boolean;
    readonly onRetry: M;
  }
) =>
  html.div
    .class(
      "flex flex-wrap items-center gap-3 rounded-lg border border-line bg-panel p-4"
    )
    .children(
      html.p
        .attr("role", "alert")
        .children(options.i18n.text("form.unavailable")),
      Button(html, {
        busy: options.isLoading,
        onPress: options.onRetry,
      }).children(options.i18n.text("unavailable.retry"))
    );

/**
 * One list on the page of the assistants: the title, news about the last change, and the list.
 *
 * Without a `list`, it says that the list loads, or that the server does not answer if `hasFailed`
 * is set.
 */
export const AccessSection = <
  M,
  L extends View.Content<M>,
  A extends View.Children<M> = [],
>(
  html: Html.H<M>,
  options: {
    readonly action?: A;
    readonly count?: string | undefined;
    readonly hasFailed: boolean;
    readonly i18n: Translator;
    readonly id: string;
    readonly isLoading: boolean;
    readonly lead?: string | undefined;
    readonly list: L | undefined;
    readonly news: string | undefined;
    readonly onRetry: M;
    readonly title: string;
    /** Focus the title after the row with the focus is gone. */
    readonly titleRef: Renderer.Ref<HTMLHeadingElement>;
  }
) => {
  const { action, count, hasFailed, i18n, id, lead, list, news } = options;

  return html.section
    .attr("aria-labelledby", id)
    .class("mt-8 max-w-230")
    .children(
      html.div
        .class(
          "mb-2.5 flex items-end justify-between gap-4 max-tablet:items-start"
        )
        .children(
          html.div.children(
            html.div.class("flex flex-wrap items-baseline gap-x-3").children(
              html.h2
                .ref(options.titleRef)
                .id(id)
                .attr("tabindex", "-1")
                .class("font-bold outline-none")
                .children(
                  options.title,
                  " ",
                  count !== undefined &&
                    html.span
                      .class("ml-0.5 font-normal text-soft tabular-nums")
                      .children(count)
                ),
              html.p
                .attr("role", "status")
                .class("text-soft wrap-anywhere")
                .children(news)
            ),
            lead !== undefined &&
              html.p.class("text-pretty text-soft").children(lead)
          ),
          ...(action ?? [])
        ),
      list ??
        (hasFailed
          ? failure(html, options)
          : ListNote(html, i18n.text("unavailable.loading")))
    );
};

/** A text in the place of a list that is empty or not there yet. */
export const ListNote = <M>(html: Html.H<M>, text: string) =>
  html.p
    .class("rounded-lg border border-line bg-panel p-4 text-soft")
    .children(text);
