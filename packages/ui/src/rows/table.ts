import { cn } from "cn";
import * as Arr from "effect/Array";
import type * as Html from "effect/ui/html/Html";
import type * as Renderer from "effect/ui/Renderer";
import type * as View from "effect/ui/View";

import { TextLink } from "#ui/links/text-link.ts";
import { Panel } from "#ui/panel.ts";
import { Tag } from "#ui/tag.ts";

/** What stands in a cell: a text, or something else, such as a `Switch`, a `SelectField` or a list of links. */
export type TableCell<M, R = never> =
  | { readonly content: View.Content<M, R> }
  | {
      /** Marks a text that needs attention, such as a date that is over. */
      readonly isProblem?: boolean;
      readonly text: string;
    };

const cellLook =
  "border-b border-line px-4 py-2.5 text-start font-normal group-last:border-b-0 @max-2xl:border-0 @max-2xl:p-0";

const headingLook = "border-b border-line px-4 py-2 text-start font-normal";

const columnName = "@max-2xl:before:content-[attr(data-column)_':_']";

const Cell = <M, R>(html: Html.H<M>, column: string, cell: TableCell<M, R>) => {
  const element = html.td.key(column).attr("data-column", column);

  return "content" in cell
    ? element
        .class(
          cn(
            cellLook,
            columnName,
            "@max-2xl:col-start-1 @max-2xl:flex @max-2xl:items-center @max-2xl:gap-2 @max-2xl:py-1 @max-2xl:before:flex-none @max-2xl:before:text-sm @max-2xl:before:text-soft @max-2xl:has-[li]:items-baseline"
          )
        )
        .children(html.div.class("grid min-w-0").children(cell.content))
    : element
        .class(
          cn(
            cellLook,
            columnName,
            "text-balance wrap-anywhere @max-2xl:col-start-1 @max-2xl:text-sm @max-2xl:text-soft"
          )
        )
        .children(
          html.span
            .class(cell.isProblem === true && "text-danger")
            .children(cell.text)
        );
};

const Title = <M>(
  html: Html.H<M>,
  {
    href,
    linkRef,
    title,
  }: {
    readonly href?: string | undefined;
    readonly linkRef?: Renderer.Ref<HTMLAnchorElement> | undefined;
    readonly title: string;
  }
) => {
  if (href === undefined) {
    return title;
  }

  const link = TextLink(html, { href }).children(title);

  return linkRef === undefined ? link : link.ref(linkRef);
};

const nameCell = <M>(
  html: Html.H<M>,
  ref: Renderer.Ref<HTMLTableCellElement> | undefined
) => (ref === undefined ? html.th : html.th.ref(ref).attr("tabindex", "-1"));

/**
 * A short table about things that have a name, such as tokens. Below 672 px of its own width, each
 * row becomes a card and each cell gets the name of its column.
 *
 * `labelledBy` is the id of the heading that names the table. A control in a cell needs a name of
 * its own that says which row it belongs to, such as "Role of Mira".
 */
export const Table = <M, R = never>(
  html: Html.H<M>,
  options: {
    /** The name of the last column, which has the `action` of each row. Only screen readers read it. Leave it out if no row has an action. */
    readonly actionColumn?: string | undefined;
    /** The names of the columns, the first one for `title`, the others for `cells`. */
    readonly columns: readonly [string, ...string[]];
    /** How many rows there are in all, if `rows` has only the first ones. */
    readonly count?: number | undefined;
    readonly labelledBy: string;
    readonly rows: readonly {
      /** One quiet button or the button of a menu. */
      readonly action?: View.Content<M, R> | undefined;
      readonly cells: readonly TableCell<M, R>[];
      /** The address of the page about this row. The title then leads there. */
      readonly href?: string | undefined;
      readonly key: string;
      /** A way to the link of the title, for a command that moves the focus there. */
      readonly linkRef?: Renderer.Ref<HTMLAnchorElement> | undefined;
      /** A way to the cell with the title, for a command that moves the focus to a row without a link. */
      readonly nameRef?: Renderer.Ref<HTMLTableCellElement> | undefined;
      /** A line below the title. */
      readonly note: string;
      /** A mark after the title, such as "Draft". */
      readonly tag?: string | undefined;
      readonly title: string;
    }[];
  }
) => {
  const { actionColumn, columns, count, labelledBy, rows } = options;
  const [titleColumn, ...cellColumns] = columns;

  return Panel(html)
    .class("@container")
    .children(
      html.table
        .attrs({
          "aria-labelledby": labelledBy,
          "aria-rowcount": count === undefined ? undefined : String(count + 1),
        })
        .class("w-full border-separate border-spacing-0 @max-2xl:block")
        .children(
          html.thead.class("text-sm text-soft @max-2xl:hidden").children(
            html.tr.children(
              html.th
                .attr("scope", "col")
                .class(cn(headingLook, "min-w-44"))
                .children(titleColumn),
              Arr.map(cellColumns, (column) =>
                html.th
                  .attr("scope", "col")
                  .key(column)
                  .class(cn(headingLook, "w-47.5"))
                  .children(column)
              ),
              actionColumn !== undefined &&
                html.th
                  .attr("scope", "col")
                  .class(cn(headingLook, "w-29"))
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
                  nameCell(html, row.nameRef)
                    .attr("scope", "row")
                    .class(cn(cellLook, "wrap-anywhere"))
                    .children(
                      html.span
                        .class("block font-bold")
                        .children(
                          Title(html, row),
                          row.tag !== undefined &&
                            html.span
                              .class("ms-1.5")
                              .children(Tag(html).children(row.tag))
                        ),
                      html.span
                        .class("block text-sm text-soft")
                        .children(row.note)
                    ),
                  Arr.zipWith(row.cells, cellColumns, (cell, column) =>
                    Cell(html, column, cell)
                  ),
                  actionColumn !== undefined &&
                    html.td
                      .class(
                        cn(
                          cellLook,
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
