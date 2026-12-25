import { cn } from "cn";
import * as Arr from "effect/Array";
import type * as Html from "effect/ui/html/Html";
import type * as View from "effect/ui/View";

export interface TableCell {
  /** Marks a text that needs attention, such as a date that is over. */
  readonly isProblem?: boolean;
  readonly text: string;
}

/**
 * A short table about things that have a name, such as tokens. Below 672 px of its own width, each
 * row becomes a card and each cell gets the name of its column.
 *
 * `labelledBy` is the id of the heading that names the table.
 */
export const Table = <M, A extends View.Content<M>>(
  html: Html.H<M>,
  options: {
    /** The name of the column with the button of each row. Only screen readers read it. */
    readonly actionColumn: string;
    /** The names of the columns, the first one for `title`, the others for `cells`. */
    readonly columns: readonly [string, ...string[]];
    readonly labelledBy: string;
    readonly rows: readonly {
      readonly action: A;
      readonly cells: readonly TableCell[];
      readonly key: string;
      /** A line below the title. */
      readonly note: string;
      readonly title: string;
    }[];
  }
) => {
  const { actionColumn, columns, labelledBy, rows } = options;
  const [titleColumn, ...cellColumns] = columns;

  const cell =
    "border-b border-line px-4 py-2.5 text-start font-normal group-last:border-b-0 @max-2xl:border-0 @max-2xl:p-0";

  const heading = "border-b border-line px-4 py-2 text-start font-normal";

  return html.div
    .class("@container rounded-lg border border-line bg-panel")
    .children(
      html.table
        .attr("aria-labelledby", labelledBy)
        .class("w-full border-separate border-spacing-0 @max-2xl:block")
        .children(
          html.thead.class("text-sm text-soft @max-2xl:hidden").children(
            html.tr.children(
              html.th.attr("scope", "col").class(heading).children(titleColumn),
              Arr.map(cellColumns, (column) =>
                html.th
                  .attr("scope", "col")
                  .key(column)
                  .class(cn(heading, "w-47.5"))
                  .children(column)
              ),
              html.th
                .attr("scope", "col")
                .class(cn(heading, "w-29"))
                .children(html.span.class("sr-only").children(actionColumn))
            )
          ),
          html.tbody.class("@max-2xl:block").children(
            Arr.map(rows, (row) =>
              html.tr
                .key(row.key)
                .class(
                  "group @max-2xl:grid @max-2xl:grid-cols-[minmax(0,1fr)_auto] @max-2xl:gap-x-3 @max-2xl:gap-y-0.5 @max-2xl:border-b @max-2xl:border-line @max-2xl:py-3 @max-2xl:pr-2 @max-2xl:pl-4 @max-2xl:last:border-b-0"
                )
                .children(
                  html.th
                    .attr("scope", "row")
                    .class(cn(cell, "wrap-anywhere"))
                    .children(
                      html.span.class("block font-bold").children(row.title),
                      html.span
                        .class("block text-sm text-soft")
                        .children(row.note)
                    ),
                  Arr.zipWith(
                    row.cells,
                    cellColumns,
                    ({ isProblem, text }, column) =>
                      html.td
                        .key(column)
                        .attr("data-column", column)
                        .class(
                          cn(
                            cell,
                            "text-balance @max-2xl:col-start-1 @max-2xl:text-sm @max-2xl:text-soft @max-2xl:before:content-[attr(data-column)_':_']"
                          )
                        )
                        .children(
                          html.span
                            .class(isProblem === true && "text-danger")
                            .children(text)
                        )
                  ),
                  html.td
                    .class(
                      cn(
                        cell,
                        "pr-2 pl-0 text-end @max-2xl:col-start-2 @max-2xl:row-span-3 @max-2xl:row-start-1 @max-2xl:self-center"
                      )
                    )
                    .children(row.action)
                )
            )
          )
        )
    );
};
