import { KeepFocus } from "@louver/ui/keep-focus";
import { Panel } from "@louver/ui/panel";
import * as Arr from "effect/Array";
import * as DateTime from "effect/DateTime";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Component from "effect/ui/Component";
import type * as Html from "effect/ui/html/Html";
import * as HtmlCommand from "effect/ui/html/HtmlCommand";
import type * as Renderer from "effect/ui/Renderer";
import type * as View from "effect/ui/View";

import { lastAnswer } from "#dashboard/api/known-items.ts";
import { AddButton } from "#dashboard/components/form/add-button.ts";
import { RetryButton } from "#dashboard/components/page-state/retry-button.ts";
import type { Translator } from "#dashboard/texts/i18n.ts";

const loadedList = <A, E>(result: AsyncResult.AsyncResult<readonly A[], E>) =>
  lastAnswer(result).pipe(
    Option.map(({ timestamp, value }) => ({
      items: value,
      now: DateTime.toDateUtc(DateTime.makeUnsafe(timestamp)),
    }))
  );

/** What stands in a section instead of a list, such as that it has nothing yet, with the `action` below it. */
export const SectionNote = <M>(
  html: Html.H<M>,
  text: string,
  action?: View.Input<M>
) =>
  Panel(html)
    .class("p-4")
    .children(
      html.p.class("max-w-[68ch] text-pretty text-soft").children(text),
      action !== undefined && html.div.class("mt-3 flex").children(action)
    );

const failure = <M>(
  html: Html.H<M>,
  options: {
    readonly i18n: Translator;
    readonly id: string;
    readonly isLoading: boolean;
    readonly onRetry: M;
  }
) =>
  Panel(html)
    .class("flex flex-wrap items-center gap-3 p-4")
    .children(
      html.p
        .attr("role", "alert")
        .children(options.i18n.text("form.unavailable")),
      RetryButton(html, {
        key: options.id,
        onEmit: { Retried: () => options.onRetry },
        props: { isBusy: options.isLoading },
      })
    );

/**
 * For `state.run(...)` after the person's own dialog did its work and closed: focuses the title of the
 * `ListSection`. With another `dialog` than `"none"` open, the focus stays there. Leave it out if the
 * answer comes after the person closed the dialog, because they can be somewhere else by then. The
 * section itself focuses its title when a button or a menu with the focus goes away.
 */
export const focusAfter = (
  title: Renderer.Ref<HTMLHeadingElement>,
  dialog: string
) =>
  dialog === "none" ? [HtmlCommand.focus(title, () => Component.noop)] : [];

/** The same for a person who closes a dialog themselves. The browser gives the focus back to its button, unless the button went away with `canManage`. */
export const focusAfterClose = (
  title: Renderer.Ref<HTMLHeadingElement>,
  dialog: string,
  { canManage }: { readonly canManage: boolean }
) => (canManage ? [] : focusAfter(title, dialog));

/** What every part of a page with a list has around it. */
export interface SectionOptions<M, B> {
  /** Stands at the end of the title, also while the list loads. */
  readonly action?: B | undefined;
  /** The button that adds something. It stands at the end of the title, or below `empty` in a list that has nothing. */
  readonly add?: { readonly label: string; readonly onPress: M } | undefined;
  /** What the section says instead of a list that has nothing. */
  readonly empty?: string;
  readonly i18n: Translator;
  /** The id of the title. Give it to the table as `labelledBy`. */
  readonly id: string;
  readonly lead?: string | undefined;
  readonly news: string | undefined;
  readonly onRetry: M;
  readonly title: string;
  /** For `focusAfter` and `focusAfterClose`. */
  readonly titleRef: Renderer.Ref<HTMLHeadingElement>;
}

/**
 * The part of a page around one list: the title with the number of things in the list, news about the
 * last change, and the `content`, or `empty` if the list `isEmpty`. While there is no `content`, it says
 * that the list loads, or that the server does not answer, with a button that sends `onRetry`. `result` is
 * the request for the list.
 */
export const SectionAround = <
  M,
  R,
  B extends View.Children<M> = [],
  C extends View.Content<M, R> = View.Content<M, R>,
>(
  html: Html.H<M>,
  options: SectionOptions<M, B> & {
    readonly content: Option.Option<C>;
    readonly count?: number | undefined;
    /** Leave it out until the list is loaded. */
    readonly isEmpty?: boolean | undefined;
    readonly result: AsyncResult.AsyncResult<unknown, unknown>;
  }
) => {
  const { add, content, count, empty, i18n, id, isEmpty, lead, news, result } =
    options;

  const addButton = (variant: "framed" | "primary") =>
    add && AddButton(html, { ...add, variant });

  const showContent = () =>
    isEmpty === true && empty !== undefined
      ? SectionNote(html, empty, addButton("primary"))
      : Option.getOrElse(content, () =>
          AsyncResult.isFailure(result)
            ? failure(html, { ...options, isLoading: result.waiting })
            : SectionNote(html, i18n.text("unavailable.loading"))
        );

  const number =
    count !== undefined &&
    html.span
      .class("ml-0.5 font-normal text-soft tabular-nums")
      .children(i18n.number(count));

  return html.section
    .onMount(KeepFocus({ next: "h2" }))
    .attr("aria-labelledby", id)
    .class("mt-8 max-w-230")
    .children(
      html.div
        .class(
          "mb-2.5 flex items-end justify-between gap-4 max-tablet:items-start"
        )
        .children(
          html.div.children(
            html.div
              .class("flex flex-wrap items-baseline gap-x-3")
              .children(
                html.h2
                  .ref(options.titleRef)
                  .id(id)
                  .attr("tabindex", "-1")
                  .class("font-bold outline-none")
                  .children(options.title, " ", number),
                html.p
                  .attr("role", "status")
                  .class("text-soft wrap-anywhere")
                  .children(news)
              ),
            lead !== undefined &&
              html.p.class("text-pretty text-soft").children(lead)
          ),
          ...(options.action ?? []),
          isEmpty === false && addButton("framed")
        ),
      showContent()
    );
};

/**
 * `SectionAround` with the list from `result`.
 *
 * `list` draws the items, usually with `Table`. `now` is the time at which they arrived. Compare
 * the times in the list with it, so that the server and the browser render the same text.
 */
export const ListSection = <M, A, E, R, B extends View.Children<M> = []>(
  html: Html.H<M>,
  options: SectionOptions<M, B> & {
    readonly empty: string;
    readonly list: (loaded: {
      readonly items: readonly A[];
      readonly now: Date;
    }) => View.Content<M, R>;
    readonly result: AsyncResult.AsyncResult<readonly A[], E>;
  }
) => {
  const loaded = loadedList(options.result);

  return SectionAround(html, {
    ...options,
    content: Option.map(loaded, options.list),
    isEmpty: loaded.pipe(
      Option.map(({ items }) => Arr.isReadonlyArrayEmpty(items)),
      Option.getOrUndefined
    ),
  });
};
