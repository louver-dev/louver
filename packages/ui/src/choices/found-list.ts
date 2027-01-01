import * as Arr from "effect/Array";
import type * as Html from "effect/ui/html/Html";
import type * as View from "effect/ui/View";

import { CheckList } from "./choices.ts";
import type { Choice } from "./choices.ts";

/**
 * A `CheckList` below a search. Pass only the `items` that fit it, and in `none` what to say when there
 * are none. While there are none, Tab goes to the empty list instead of past it, and from there to the
 * first item once it is there. Without a search, leave `none` out.
 */
export const FoundList = <M, S extends View.Content<M> = never>(
  html: Html.H<M>,
  options: {
    /** Keeps the room of a long list while the search finds less, so that nothing around it moves. */
    readonly isSteady?: boolean | undefined;
    readonly items: readonly Choice<S>[];
    readonly label: string;
    readonly none?: string | undefined;
    /** Stands below the items, for example how many there are. Screen readers say it when it changes. */
    readonly note?: string | undefined;
    /** Runs when the person comes near the end of the items. Leave it out if there are no more. */
    readonly onMore?: M | undefined;
    readonly onPick: (value: string) => M;
    /** What the person looks for. The list goes to its top when it changes. */
    readonly search?: string | undefined;
  }
) => {
  const { isSteady, items, label, none, note, onMore, onPick, search } =
    options;

  const isEmpty = Arr.isReadonlyArrayEmpty(items);

  return html.div
    .attrs(
      none === undefined
        ? {}
        : {
            "aria-label": label,
            role: "group",
            tabindex: isEmpty ? "0" : "-1",
          }
    )
    .class(
      "rounded-sm",
      isSteady === true && "min-h-[calc(min(21rem,60dvh)+1.75rem)]"
    )
    .children(
      !isEmpty && CheckList(html, { items, onMore, onPick, search }),
      html.p
        .attr("role", "status")
        .class(
          "text-soft not-empty:px-2 not-empty:pt-1.5 not-empty:pb-1",
          !isEmpty && "text-sm"
        )
        .children(isEmpty ? none : note)
    );
};
