import type * as Html from "effect/ui/html/Html";
import type * as View from "effect/ui/View";

import { ListSearch } from "./list-search.ts";

/**
 * A list with its search above it. `status` says how many things the list has. While `answer` says that
 * the rows do not belong to the text of the search yet, they are paler.
 */
export const SearchedRows = <M, R, E extends View.Children<M> = []>(
  html: Html.H<M>,
  options: {
    readonly answer: "answered" | "failed" | "waiting";
    /** Stands at the end of the line with the search, such as the button for a new thing. */
    readonly end?: E;
    readonly rows: View.Content<M, R>;
    readonly search: Parameters<typeof ListSearch<M>>[1];
    readonly status: string | undefined;
  }
) => {
  const { answer, end, rows, search, status } = options;

  return [
    html.div
      .class("mb-4 flex flex-wrap items-center gap-x-4 gap-y-3")
      .children(
        ListSearch(html, search),
        html.p
          .attr("role", "status")
          .class("me-auto text-soft tabular-nums empty:absolute")
          .children(status),
        ...(end ?? [])
      ),
    html.div
      .attr("aria-busy", answer === "answered" ? undefined : "true")
      .class(
        answer !== "answered" &&
          "opacity-60 transition-opacity delay-300 duration-200"
      )
      .children(rows),
  ] as const;
};
